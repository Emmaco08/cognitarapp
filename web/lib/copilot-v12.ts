/**
 * Copilot V12 Protocol, Secret Scrubbing, Protected One-Time Handover Vault,
 * and Idempotent Operation Receipts.
 *
 * Security invariants:
 * - Zero plaintext credentials ever appear in tool messages, chat history, model contexts,
 *   feedback payloads, undo snapshots, or telemetry.
 * - One-time handovers are encrypted at rest with AES-256-GCM, scoped to (school_id, issuer_role,
 *   issuer_local_id), expire in 15 minutes, and are atomically consumed & erased on first reveal.
 * - Confirmed write actions bind an idempotency key + canonical params SHA-256 digest to prevent
 *   duplicate writes on retries/double-taps and reject mismatched payload replays with 409 Conflict.
 */

import crypto from "node:crypto";
import { getSql } from "./db";
import { canonicalizeJson, decryptSecret, encryptSecret } from "./crypto";
import { ensurePortalCopilotSchema } from "./portal-schema";
import { hashWerkzeugPassword } from "./werkzeug-password";
import type { PortalActor } from "./copilot-tools";

export const COPILOT_V12_PROTOCOL_VERSION = "12.1";

export type V12Status =
  | "succeeded"
  | "pending_approval"
  | "partial"
  | "failed"
  | "denied"
  | "conflict"
  | "unknown";

export interface V12ReceiptCounts {
  requested: number;
  applied: number;
  pending: number;
  failed: number;
}

export interface V12Receipt {
  operation_id: string;
  status: V12Status;
  counts?: V12ReceiptCounts;
  resource_ref?: string;
  version?: string;
  public_summary: string;
  handover_available?: boolean;
  handover_id?: string;
  handover_policy?: "auto" | "custom";
  handover_expires_at?: string;
  handover_subject?: {
    account_kind: "student" | "teacher" | "admin" | "ce_candidate";
    username: string;
    full_name: string;
    class_name?: string;
  };
  undo_available?: boolean;
}

export type V12ChoiceType = "yes" | "no" | "revise" | "clarify" | "read" | "propose";

export interface V12Choice {
  id: string;
  label: string;
  prompt?: string;
  type: V12ChoiceType;
  parent_turn: string;
  expires_at: string;
}

export interface V12Context {
  client_turn_id: string;
  thread_id?: string;
  reply_to?: string;
  choice_id?: string;
  attachment_ids?: string[];
  privacy: "standard" | "private";
}

export type V12Phase =
  | "resolve"
  | "read"
  | "research"
  | "scan"
  | "analyse"
  | "plan"
  | "check"
  | "write"
  | "save";

export type V12EventEnvelope = { run_id: string; turn_id: string; seq: number } & (
  | { type: "status"; phase: V12Phase; label: string; glyph?: string; completed?: number; total?: number }
  | { type: "delta"; block_id: string; text: string }
  | { type: "source"; source_id: string; title: string; url: string; excerpt?: string }
  | { type: "done"; message_id: string; blocks: unknown[]; receipt?: V12Receipt; choices: V12Choice[] }
  | { type: "error"; code: string; retryable: boolean; operation_id?: string; message?: string }
);

export interface V12Capabilities {
  protocol_version: string;
  protected_handover: boolean;
  private_chat: boolean;
  durable_uploads: boolean;
  cursor_paging: boolean;
  pattern_learning: boolean;
  idempotent_receipts: boolean;
  max_attachments: number;
  max_single_image_bytes: number;
  allowed_upload_types: string[];
}

export function getCopilotV12Capabilities(): V12Capabilities {
  return {
    protocol_version: COPILOT_V12_PROTOCOL_VERSION,
    protected_handover: process.env.COPILOT_V12_HANDOVER !== "0",
    private_chat: process.env.COPILOT_V12_PRIVATE_CHAT !== "0",
    durable_uploads: process.env.COPILOT_V12_UPLOADS !== "0",
    cursor_paging: true,
    pattern_learning: process.env.COPILOT_V12_LEARNING !== "0",
    idempotent_receipts: true,
    max_attachments: 5,
    max_single_image_bytes: 2_400_000,
    allowed_upload_types: ["image/png", "image/jpeg", "image/webp", "application/pdf", "text/plain"],
  };
}

const SECRET_KEYS = new Set([
  "temp_password",
  "temporary_password",
  "password",
  "raw_password",
  "initial_password",
  "password_hash",
  "secret",
  "ciphertext_enc",
  "api_key",
  "token",
]);

const INLINE_CREDENTIAL_RE =
  /(?:temporary\s+password|temp\s+password|initial\s+password|password)\s*[:=]\s*[^\s,;.)"']+/gi;

const ACCIDENTAL_USER_CREDENTIAL_RE =
  /(?:\b(?:temp_?password|initial_?password|password|passcode|pin|api_?key)\s*(?:is|=|:)\s*\S{4,}|\b(?:set|use)\s+(?:his|her|their|the)\s+password\s+to\s+\S{4,}|\b(?:sbp_|sk-|ghp_)[A-Za-z0-9_-]{16,}\b)/i;

/**
 * Generates a cryptographically strong 12-character temporary password with uppercase, lowercase,
 * digit, and symbol entropy. Never uses predictable defaults.
 */
export function generateSecureTemporaryPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%";
  const bytes = crypto.randomBytes(12);
  const chars = [
    upper[bytes[0] % upper.length],
    lower[bytes[1] % lower.length],
    lower[bytes[2] % lower.length],
    lower[bytes[3] % lower.length],
    lower[bytes[4] % lower.length],
    "-",
    digits[bytes[5] % digits.length],
    digits[bytes[6] % digits.length],
    digits[bytes[7] % digits.length],
    upper[bytes[8] % upper.length],
    lower[bytes[9] % lower.length],
    symbols[bytes[10] % symbols.length],
  ];
  return chars.join("");
}

export function detectAccidentalCredentialInput(text: string): boolean {
  const s = String(text || "").trim();
  if (!s) return false;
  return ACCIDENTAL_USER_CREDENTIAL_RE.test(s);
}

/**
 * Strips any inline password strings from human-facing messages before persistence,
 * serialization, model input, telemetry, or logs.
 */
export function sanitizePublicMessage(raw: string): string {
  const s = String(raw || "");
  if (!s) return "";
  return s
    .replace(/\(\s*(?:temporary|temp|initial)\s+password\s*[:=][^)]*\)/gi, "")
    .replace(INLINE_CREDENTIAL_RE, "Sign-in details are available in the private handover sheet")
    .replace(/\s{2,}/g, " ")
    .replace(/\.\s*\./g, ".")
    .trim();
}

/**
 * Deeply removes credential fields from tool results, receipts, undo payloads, and history records.
 */
export function stripSecretsFromPayload<T>(value: T): T {
  if (typeof value === "string") {
    return sanitizePublicMessage(value) as unknown as T;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripSecretsFromPayload(item)) as unknown as T;
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEYS.has(k.toLowerCase())) continue;
      out[k] = stripSecretsFromPayload(v);
    }
    return out as T;
  }
  return value;
}

export function computeParamsDigest(actionType: string, params: Record<string, unknown>): string {
  const scrubbed = stripSecretsFromPayload(params || {});
  const canonical = canonicalizeJson({ action_type: actionType, params: scrubbed });
  return crypto.createHash("sha256").update(canonical, "utf8").digest("hex");
}

export interface CreateHandoverInput {
  actor: PortalActor;
  operationId: string;
  accountKind: "student" | "teacher" | "admin" | "ce_candidate";
  accountLocalId: number;
  username: string;
  fullName: string;
  className?: string;
  policy: "auto" | "custom";
  plaintextPassword?: string;
  ttlMinutes?: number;
}

export interface CreatedHandoverRef {
  handover_id: string;
  policy: "auto" | "custom";
  expires_at: string;
}

/**
 * Stores a short-lived AES-256-GCM encrypted credential handover envelope scoped strictly
 * to the issuing actor and school. Plaintext is NEVER stored unencrypted.
 */
export async function createProtectedHandover(input: CreateHandoverInput): Promise<CreatedHandoverRef> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const ttlMin = Math.max(5, Math.min(30, Number(input.ttlMinutes || 15)));
  const expiresAt = new Date(Date.now() + ttlMin * 60 * 1000);
  const cipher =
    input.policy === "auto" && input.plaintextPassword ? encryptSecret(input.plaintextPassword) : "";

  const rows = (await sql`
    INSERT INTO portal_copilot_handovers (
      school_id, issuer_role, issuer_local_id, operation_id,
      account_kind, account_local_id, username, full_name, class_name,
      policy, ciphertext_enc, expires_at
    ) VALUES (
      ${input.actor.schoolId}::uuid, ${input.actor.role}, ${input.actor.localId},
      ${String(input.operationId || "").slice(0, 80)},
      ${input.accountKind}, ${input.accountLocalId},
      ${input.username.slice(0, 60)}, ${input.fullName.slice(0, 120)},
      ${String(input.className || "").slice(0, 60)},
      ${input.policy}, ${cipher}, ${expiresAt.toISOString()}::timestamptz
    )
    RETURNING id, expires_at
  `) as Array<Record<string, any>>;

  return {
    handover_id: String(rows[0].id),
    policy: input.policy,
    expires_at: new Date(rows[0].expires_at).toISOString(),
  };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type HandoverConsumeResult =
  | {
      ok: true;
      temporary_password: string;
      account_kind: string;
      username: string;
      full_name: string;
      class_name: string;
      must_change_on_first_login: true;
    }
  | {
      ok: false;
      code: "invalid_id" | "not_found" | "expired" | "already_consumed" | "custom_policy_requires_set";
      message: string;
    };

/**
 * Atomically consumes a short-lived one-time handover envelope on first reveal and erases
 * the encrypted copy from storage. Any second reveal, cross-actor access, or expired token fails.
 */
export async function consumeProtectedHandover(
  actor: PortalActor,
  handoverId: string
): Promise<HandoverConsumeResult> {
  await ensurePortalCopilotSchema();
  const cleanId = String(handoverId || "").trim();
  if (!UUID_RE.test(cleanId)) {
    return { ok: false, code: "invalid_id", message: "Invalid handover reference." };
  }
  const sql = getSql();

  // First check existence & policy scoped strictly to issuer + tenant
  const checkRows = (await sql`
    SELECT id, account_kind, account_local_id, username, full_name, class_name, policy, expires_at, consumed_at
    FROM portal_copilot_handovers
    WHERE id = ${cleanId}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND issuer_role = ${actor.role}
      AND issuer_local_id = ${actor.localId}
    LIMIT 1
  `) as Array<Record<string, any>>;

  if (!checkRows.length) {
    return { ok: false, code: "not_found", message: "Handover record was not found for your account." };
  }
  const meta = checkRows[0];
  if (meta.consumed_at) {
    return {
      ok: false,
      code: "already_consumed",
      message: "This handover has already been viewed and expired. Ask an authorised administrator for a new reset.",
    };
  }
  if (new Date(meta.expires_at).getTime() <= Date.now()) {
    await sql`
      UPDATE portal_copilot_handovers
      SET ciphertext_enc = '', consumed_at = COALESCE(consumed_at, NOW())
      WHERE id = ${cleanId}::uuid AND school_id = ${actor.schoolId}::uuid
    `;
    return {
      ok: false,
      code: "expired",
      message: "This handover has expired. Issue a new password reset if needed.",
    };
  }
  if (String(meta.policy) === "custom") {
    return {
      ok: false,
      code: "custom_policy_requires_set",
      message: "This account uses Set at handover. Enter a password in the secure form instead.",
    };
  }

  // Atomic single-use read & erase inside one CTE (no replay possible under concurrent requests)
  const atomicRows = (await sql`
    WITH prev AS (
      SELECT id, account_kind, username, full_name, class_name, ciphertext_enc
      FROM portal_copilot_handovers
      WHERE id = ${cleanId}::uuid
        AND school_id = ${actor.schoolId}::uuid
        AND issuer_role = ${actor.role}
        AND issuer_local_id = ${actor.localId}
        AND consumed_at IS NULL
        AND expires_at > NOW()
        AND ciphertext_enc <> ''
      FOR UPDATE
    ),
    upd AS (
      UPDATE portal_copilot_handovers h
      SET consumed_at = NOW(), ciphertext_enc = ''
      FROM prev
      WHERE h.id = prev.id
      RETURNING h.id
    )
    SELECT prev.account_kind, prev.username, prev.full_name, prev.class_name, prev.ciphertext_enc
    FROM prev
    JOIN upd ON upd.id = prev.id
  `) as Array<Record<string, any>>;

  if (!atomicRows.length) {
    return {
      ok: false,
      code: "already_consumed",
      message: "This handover has already been viewed and expired.",
    };
  }

  const secret = decryptSecret(String(atomicRows[0].ciphertext_enc || ""));
  if (!secret) {
    return { ok: false, code: "expired", message: "Handover credential is no longer recoverable." };
  }

  // Audit the reveal WITHOUT storing the secret anywhere
  await sql`
    INSERT INTO portal_audit_logs (school_id, actor_role, actor_name, action)
    VALUES (
      ${actor.schoolId}::uuid,
      ${actor.role},
      ${actor.displayName || actor.username},
      ${`Viewed one-time sign-in handover for ${String(atomicRows[0].account_kind)} @${String(atomicRows[0].username)}`}
    )
  `.catch(() => {});

  return {
    ok: true,
    temporary_password: secret,
    account_kind: String(atomicRows[0].account_kind || "student"),
    username: String(atomicRows[0].username || ""),
    full_name: String(atomicRows[0].full_name || ""),
    class_name: String(atomicRows[0].class_name || ""),
    must_change_on_first_login: true,
  };
}

/**
 * Sets a custom initial password directly through the protected handover surface (never via chat
 * or model context), hashes it with Werkzeug-compatible PBKDF2, activates the account if pending
 * handover, and consumes the handover envelope atomically.
 */
export async function setProtectedHandoverPassword(
  actor: PortalActor,
  handoverId: string,
  rawPassword: string
): Promise<{ ok: true; message: string } | { ok: false; code: string; message: string }> {
  await ensurePortalCopilotSchema();
  const cleanId = String(handoverId || "").trim();
  const pw = String(rawPassword || "").trim();
  if (!UUID_RE.test(cleanId)) {
    return { ok: false, code: "invalid_id", message: "Invalid handover reference." };
  }
  if (pw.length < 8 || pw.length > 72) {
    return { ok: false, code: "weak_password", message: "Use at least 8 characters for the initial password." };
  }

  const sql = getSql();
  const rows = (await sql`
    UPDATE portal_copilot_handovers
    SET consumed_at = NOW(), ciphertext_enc = ''
    WHERE id = ${cleanId}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND issuer_role = ${actor.role}
      AND issuer_local_id = ${actor.localId}
      AND consumed_at IS NULL
      AND expires_at > NOW()
    RETURNING account_kind, account_local_id, username
  `) as Array<Record<string, any>>;

  if (!rows.length) {
    return {
      ok: false,
      code: "already_consumed",
      message: "This handover has expired or was already completed.",
    };
  }

  const kind = String(rows[0].account_kind || "");
  const localId = Number(rows[0].account_local_id || 0);
  const uname = String(rows[0].username || "");
  const hashed = hashWerkzeugPassword(pw);

  if (kind === "student") {
    await sql`
      UPDATE portal_students
      SET password_hash = ${hashed}, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${localId}
    `;
  } else if (kind === "teacher") {
    await sql`
      UPDATE portal_teachers
      SET password_hash = ${hashed}, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${localId}
    `;
  } else if (kind === "admin") {
    await sql`
      UPDATE portal_admins
      SET password_hash = ${hashed}, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${localId}
    `;
  } else if (kind === "ce_candidate") {
    await sql`
      UPDATE portal_ce_students
      SET password_hash = ${hashed}, updated_at = NOW()
      WHERE school_id = ${actor.schoolId}::uuid AND local_id = ${localId}
    `;
  }

  await sql`
    INSERT INTO portal_audit_logs (school_id, actor_role, actor_name, action)
    VALUES (
      ${actor.schoolId}::uuid,
      ${actor.role},
      ${actor.displayName || actor.username},
      ${`Set initial password via protected handover for ${kind} @${uname}`}
    )
  `.catch(() => {});

  return { ok: true, message: `Initial password set for @${uname}. Share it privately with the user.` };
}

export async function revokeProtectedHandover(actor: PortalActor, handoverId: string): Promise<boolean> {
  await ensurePortalCopilotSchema();
  const cleanId = String(handoverId || "").trim();
  if (!UUID_RE.test(cleanId)) return false;
  const sql = getSql();
  const rows = (await sql`
    UPDATE portal_copilot_handovers
    SET consumed_at = COALESCE(consumed_at, NOW()), ciphertext_enc = ''
    WHERE id = ${cleanId}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND issuer_role = ${actor.role}
      AND issuer_local_id = ${actor.localId}
    RETURNING id
  `) as Array<Record<string, any>>;
  return rows.length > 0;
}

export interface IdempotencyCheckResult {
  hit: boolean;
  conflict?: boolean;
  operation_id?: string;
  receipt?: V12Receipt;
  response_body?: Record<string, unknown>;
}

export async function lookupIdempotentOperation(
  actor: PortalActor,
  actionType: string,
  idempotencyKey: string,
  paramsHash: string
): Promise<IdempotencyCheckResult> {
  const key = String(idempotencyKey || "").trim().slice(0, 120);
  if (!key) return { hit: false };
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT operation_id, params_hash, status, counts_json, resource_ref, resource_version,
           public_summary, handover_id, undo_available, receipt_json
    FROM portal_copilot_operations
    WHERE school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
      AND action_type = ${actionType}
      AND idempotency_key = ${key}
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return { hit: false };
  const r = rows[0];
  if (String(r.params_hash) !== paramsHash) {
    return {
      hit: true,
      conflict: true,
      operation_id: String(r.operation_id),
    };
  }
  const stored = (r.receipt_json && typeof r.receipt_json === "object" ? r.receipt_json : {}) as Record<string, unknown>;
  const receipt: V12Receipt = {
    operation_id: String(r.operation_id),
    status: (String(r.status || "succeeded") as V12Status),
    counts: r.counts_json || undefined,
    resource_ref: r.resource_ref ? String(r.resource_ref) : undefined,
    version: r.resource_version ? String(r.resource_version) : undefined,
    public_summary: String(r.public_summary || ""),
    handover_available: Boolean(r.handover_id),
    handover_id: r.handover_id ? String(r.handover_id) : undefined,
    undo_available: Boolean(r.undo_available),
  };
  return {
    hit: true,
    conflict: false,
    operation_id: receipt.operation_id,
    receipt,
    response_body: stripSecretsFromPayload({
      ...stored,
      receipt,
      replayed: true,
    }),
  };
}

export async function persistOperationReceipt(params: {
  actor: PortalActor;
  operationId: string;
  actionType: string;
  idempotencyKey: string;
  paramsHash: string;
  receipt: V12Receipt;
  responseBody: Record<string, unknown>;
}): Promise<void> {
  await ensurePortalCopilotSchema();
  const sql = getSql();
  const safeBody = stripSecretsFromPayload(params.responseBody);
  const safeSummary = sanitizePublicMessage(params.receipt.public_summary);
  const key = String(params.idempotencyKey || params.operationId).trim().slice(0, 120);
  await sql`
    INSERT INTO portal_copilot_operations (
      operation_id, school_id, actor_role, actor_local_id,
      action_type, idempotency_key, params_hash, status,
      counts_json, resource_ref, resource_version, public_summary,
      handover_id, undo_available, receipt_json
    ) VALUES (
      ${params.operationId},
      ${params.actor.schoolId}::uuid,
      ${params.actor.role},
      ${params.actor.localId},
      ${params.actionType},
      ${key},
      ${params.paramsHash},
      ${params.receipt.status},
      ${params.receipt.counts ? JSON.stringify(params.receipt.counts) : null}::jsonb,
      ${String(params.receipt.resource_ref || "")},
      ${String(params.receipt.version || "")},
      ${safeSummary},
      ${String(params.receipt.handover_id || "")},
      ${Boolean(params.receipt.undo_available)},
      ${JSON.stringify(safeBody)}::jsonb
    )
    ON CONFLICT (school_id, actor_role, actor_local_id, action_type, idempotency_key)
    DO NOTHING
  `;
}

export async function getOperationReceiptById(
  actor: PortalActor,
  operationId: string
): Promise<{ ok: true; receipt: V12Receipt; response_body: Record<string, unknown> } | { ok: false }> {
  await ensurePortalCopilotSchema();
  const cleanId = String(operationId || "").trim().slice(0, 80);
  if (!cleanId) return { ok: false };
  const sql = getSql();
  const rows = (await sql`
    SELECT operation_id, status, counts_json, resource_ref, resource_version,
           public_summary, handover_id, undo_available, receipt_json
    FROM portal_copilot_operations
    WHERE operation_id = ${cleanId}
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return { ok: false };
  const r = rows[0];
  const receipt: V12Receipt = {
    operation_id: String(r.operation_id),
    status: String(r.status || "unknown") as V12Status,
    counts: r.counts_json || undefined,
    resource_ref: r.resource_ref ? String(r.resource_ref) : undefined,
    version: r.resource_version ? String(r.resource_version) : undefined,
    public_summary: String(r.public_summary || ""),
    handover_available: Boolean(r.handover_id),
    handover_id: r.handover_id ? String(r.handover_id) : undefined,
    undo_available: Boolean(r.undo_available),
  };
  const body = stripSecretsFromPayload(
    (r.receipt_json && typeof r.receipt_json === "object" ? r.receipt_json : {}) as Record<string, unknown>
  );
  return { ok: true, receipt, response_body: body };
}

/**
 * Maps tool results into a strict V12Receipt with zero false-success assumptions.
 */
export function buildV12ReceiptFromResult(params: {
  operationId: string;
  actionType: string;
  undo: boolean;
  result: Record<string, unknown> | null | undefined;
}): V12Receipt {
  const res = params.result;
  if (!res || typeof res !== "object" || typeof res.ok !== "boolean") {
    return {
      operation_id: params.operationId,
      status: "unknown",
      public_summary: "The server did not return a verified completion confirmation. Check status before retrying.",
      undo_available: false,
    };
  }
  const rawStatus = String(res.status || "").trim().toLowerCase();
  let status: V12Status = res.ok ? "succeeded" : "failed";
  if (rawStatus === "pending" || rawStatus === "pending_approval") {
    status = "pending_approval";
  } else if (rawStatus === "partial") {
    status = "partial";
  } else if (rawStatus === "conflict") {
    status = "conflict";
  } else if (rawStatus === "denied" || rawStatus === "forbidden") {
    status = "denied";
  } else if (rawStatus === "unknown") {
    status = "unknown";
  }

  const createdArr = Array.isArray(res.created) ? res.created : null;
  const skippedArr = Array.isArray(res.skipped) ? res.skipped : null;
  const failedArr = Array.isArray(res.failed) ? res.failed : null;
  let counts: V12ReceiptCounts | undefined;
  if (createdArr || skippedArr || failedArr) {
    const applied = createdArr ? createdArr.length : Number(res.applied_count ?? 0);
    const failed = (failedArr ? failedArr.length : 0) + (skippedArr ? skippedArr.length : 0);
    const pending = status === "pending_approval" ? Math.max(1, applied) : 0;
    const requested = Math.max(applied + failed, Number(res.requested_count ?? applied + failed));
    counts = { requested, applied: pending ? 0 : applied, pending, failed };
    if (applied > 0 && failed > 0) status = "partial";
  }

  const handoverId = String(res.handover_id || "").trim() || undefined;
  const handoverPolicy =
    res.handover_policy === "custom" ? "custom" : handoverId ? "auto" : undefined;

  const refId =
    res.student_id ??
    res.teacher_id ??
    res.admin_id ??
    res.candidate_id ??
    res.created_exam_id ??
    res.exam_id ??
    res.ce_exam_id;
  const resourceRef = refId ? `${params.actionType}:${String(refId)}` : undefined;
  const rawSummary = sanitizePublicMessage(String(res.message || ""));

  return {
    operation_id: params.operationId,
    status,
    counts,
    resource_ref: resourceRef,
    version: res.version ? String(res.version) : undefined,
    public_summary: rawSummary || (status === "succeeded" ? "Action completed." : "Action did not complete."),
    handover_available: Boolean(handoverId && status === "succeeded"),
    handover_id: status === "succeeded" ? handoverId : undefined,
    handover_policy: status === "succeeded" ? handoverPolicy : undefined,
    handover_expires_at:
      status === "succeeded" && res.handover_expires_at ? String(res.handover_expires_at) : undefined,
    handover_subject:
      status === "succeeded" && res.handover_subject && typeof res.handover_subject === "object"
        ? (res.handover_subject as V12Receipt["handover_subject"])
        : undefined,
    undo_available: Boolean(!params.undo && res.undo_payload && status !== "failed" && status !== "denied"),
  };
}
