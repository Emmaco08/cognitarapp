/**
 * Durable Scoped Attachment Upload Sessions for Copilot V12.
 *
 * Flow:
 *   POST /api/v1/ai/copilot-uploads           -> inspect type/size/magic bytes, store encrypted payload -> state='checking'|'ready'
 *   POST /api/v1/ai/copilot-uploads/[id]/complete -> finalize server verification -> state='ready'
 *   GET  /api/v1/ai/copilot-uploads/[id]      -> status metadata or (?preview=1) private no-store preview
 *   DELETE /api/v1/ai/copilot-uploads/[id]    -> cancel & purge owned upload
 *
 * Security invariants:
 * - Every lookup and resolution strictly enforces (school_id, actor_role, actor_local_id).
 * - Image data URLs are verified via magic-byte sniffing (PNG/JPEG/WEBP) and encrypted at rest.
 * - PDFs and TXT files are validated for headers, bounded sizes, and non-encrypted readable streams.
 * - Rejects foreign, duplicate, expired, or unready upload IDs atomically on copilot-agent submit.
 */

import crypto from "node:crypto";
import { getSql } from "./db";
import { decryptSecret, encryptSecret } from "./crypto";
import { ensurePortalCopilotSchema } from "./portal-schema";
import {
  extractDocumentFromBase64,
  parseStructuredQuestionsFromText,
} from "./document-extract";
import {
  AttachmentMetaSummary,
  MAX_ATTACHMENTS,
  MAX_VISION_IMAGES,
  ValidateAttachmentsResult,
  ValidatedAttachment,
  deduplicateExtractedQuestions,
  sanitizeFilename,
  validateDataUrlImage,
} from "./copilot-uploads";
import type { PortalActor } from "./copilot-tools";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_UPLOAD_BYTES = 3_200_000;
const MAX_EXTRACTED_CHARS = 24_000;
const UPLOAD_TTL_MINUTES = 45;

export type UploadSessionState = "uploading" | "checking" | "ready" | "failed" | "expired";

export interface UploadSessionSummary {
  upload_id: string;
  filename: string;
  mime_type: string;
  kind: "image" | "pdf" | "document";
  size_bytes: number;
  sha256: string;
  state: UploadSessionState;
  error_message?: string;
  preview_available: boolean;
  expires_at: string;
}

function decodeEncryptedDataUrls(enc: unknown): string[] {
  if (!enc || typeof enc !== "string") return [];
  const dec = decryptSecret(enc).trim();
  if (!dec) return [];
  if (dec.startsWith("[")) {
    try {
      const arr = JSON.parse(dec);
      if (Array.isArray(arr)) {
        return arr.filter((x): x is string => typeof x === "string" && x.startsWith("data:image/"));
      }
    } catch {
      return [];
    }
  }
  return dec.startsWith("data:image/") ? [dec] : [];
}

export function sniffDocumentMagic(buf: Buffer, filename: string, mimeType: string): {
  ok: boolean;
  kind: "image" | "pdf" | "document";
  error?: string;
} {
  const lowerName = filename.toLowerCase();
  const lowerMime = mimeType.toLowerCase();
  const isZip = buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b;

  if (lowerMime.startsWith("image/") || /\.(png|jpe?g|webp)$/i.test(lowerName)) {
    const isPng = buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    const isJpg = buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    const isWebp =
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP";
    if (!isPng && !isJpg && !isWebp) {
      return { ok: false, kind: "image", error: "Image header verification failed. Use PNG, JPEG, or WEBP." };
    }
    return { ok: true, kind: "image" };
  }
  if (lowerMime === "application/pdf" || lowerName.endsWith(".pdf")) {
    const head = buf.subarray(0, 8).toString("ascii");
    if (!head.startsWith("%PDF-")) {
      return { ok: false, kind: "pdf", error: "Damaged or disguised PDF header." };
    }
    const sampleStr = buf.subarray(0, Math.min(buf.length, 32768)).toString("latin1");
    if (/\/Encrypt\b/.test(sampleStr)) {
      return { ok: false, kind: "pdf", error: "Encrypted PDFs are not supported. Upload an unlocked copy." };
    }
    return { ok: true, kind: "pdf" };
  }
  if (
    lowerName.endsWith(".docx") ||
    lowerMime.includes("wordprocessingml")
  ) {
    if (!isZip) {
      return { ok: false, kind: "document", error: "Damaged DOCX archive." };
    }
    return { ok: true, kind: "document" };
  }
  if (
    lowerName.endsWith(".xlsx") ||
    lowerMime.includes("spreadsheetml")
  ) {
    if (!isZip) {
      return { ok: false, kind: "document", error: "Damaged XLSX workbook." };
    }
    return { ok: true, kind: "document" };
  }
  if (
    lowerMime === "text/plain" ||
    lowerMime === "text/csv" ||
    lowerMime === "text/comma-separated-values" ||
    lowerMime === "application/csv" ||
    lowerMime === "application/json" ||
    lowerMime === "text/json" ||
    lowerMime === "application/rtf" ||
    lowerMime === "text/rtf" ||
    lowerName.endsWith(".txt") ||
    lowerName.endsWith(".md") ||
    lowerName.endsWith(".csv") ||
    lowerName.endsWith(".json") ||
    lowerName.endsWith(".rtf")
  ) {
    // Reject binary disguised as text
    const nullBytes = buf.subarray(0, Math.min(buf.length, 2048)).includes(0x00);
    if (nullBytes) {
      return { ok: false, kind: "document", error: "Unsupported binary content disguised as plain text." };
    }
    return { ok: true, kind: "document" };
  }
  return {
    ok: false,
    kind: "document",
    error: "Unsupported file format. Choose PNG, JPEG, WEBP, PDF, DOCX, XLSX, CSV, JSON, or TXT.",
  };
}

export async function createDurableUploadSession(params: {
  actor: PortalActor;
  filename: string;
  mimeType?: string;
  dataUrl?: string;
  fileBase64?: string;
  extractedText?: string;
  autoComplete?: boolean;
}): Promise<{ ok: true; session: UploadSessionSummary } | { ok: false; error: string }> {
  await ensurePortalCopilotSchema();
  const filename = sanitizeFilename(params.filename);
  const mimeType = String(params.mimeType || "application/octet-stream").trim().slice(0, 80);
  const rawDataUrl = String(params.dataUrl || "").trim();
  const rawBase64 = String(params.fileBase64 || "").trim();
  let extractedText = String(params.extractedText || "").trim().slice(0, MAX_EXTRACTED_CHARS);

  let rawBuf: Buffer;
  let validatedDataUrlPayload = "";
  let kind: "image" | "pdf" | "document" = "document";

  if (rawDataUrl && rawDataUrl.toLowerCase().startsWith("data:image/")) {
    const chk = validateDataUrlImage(rawDataUrl);
    if (!chk.ok) return { ok: false, error: chk.error };
    validatedDataUrlPayload = chk.dataUrl;
    const b64Part = chk.dataUrl.split(",", 2)[1] || "";
    rawBuf = Buffer.from(b64Part, "base64");
    kind = "image";
  } else if (rawBase64) {
    const cleanedB64 = rawBase64.includes(",") && rawBase64.startsWith("data:") ? rawBase64.split(",", 2)[1] : rawBase64;
    rawBuf = Buffer.from(cleanedB64.replace(/\s+/g, ""), "base64");
    if (!rawBuf.length) return { ok: false, error: "Uploaded file is empty." };
    if (rawBuf.length > MAX_UPLOAD_BYTES) {
      return { ok: false, error: "File exceeds the 3.2 MB limit." };
    }
    const sniff = sniffDocumentMagic(rawBuf, filename, mimeType);
    if (!sniff.ok) return { ok: false, error: sniff.error || "Unsupported file format." };
    kind = sniff.kind;
    if (kind === "image") {
      const m = mimeType.startsWith("image/") ? mimeType : "image/jpeg";
      const dataUrl = `data:${m};base64,${rawBuf.toString("base64")}`;
      const chk = validateDataUrlImage(dataUrl);
      if (!chk.ok) return { ok: false, error: chk.error };
      validatedDataUrlPayload = chk.dataUrl;
    } else {
      const doc = extractDocumentFromBase64(rawBuf.toString("base64"), filename);
      if (!extractedText && doc.text) {
        extractedText = doc.text.slice(0, MAX_EXTRACTED_CHARS);
      }
      if (!validatedDataUrlPayload && doc.images.length > 0) {
        const cleanPages: string[] = [];
        for (const img of doc.images.slice(0, 4)) {
          const chk = validateDataUrlImage(img);
          if (chk.ok) cleanPages.push(chk.dataUrl);
        }
        if (cleanPages.length === 1) {
          validatedDataUrlPayload = cleanPages[0];
        } else if (cleanPages.length > 1) {
          validatedDataUrlPayload = JSON.stringify(cleanPages);
        }
      }
    }
  } else if (extractedText) {
    rawBuf = Buffer.from(extractedText, "utf8");
    kind = filename.toLowerCase().endsWith(".pdf") ? "pdf" : "document";
  } else {
    return { ok: false, error: "Provide file data or extracted text to upload." };
  }

  if (rawBuf.length > MAX_UPLOAD_BYTES) {
    return { ok: false, error: "File exceeds the 3.2 MB limit." };
  }

  const sha256 = crypto.createHash("sha256").update(rawBuf).digest("hex");
  const expiresAt = new Date(Date.now() + UPLOAD_TTL_MINUTES * 60 * 1000);
  const initialState: UploadSessionState = params.autoComplete === false ? "checking" : "ready";
  const encryptedDataUrl = validatedDataUrlPayload ? encryptSecret(validatedDataUrlPayload) : "";

  const sql = getSql();
  const rows = (await sql`
    INSERT INTO portal_copilot_uploads (
      school_id, actor_role, actor_local_id, filename, mime_type, kind,
      size_bytes, sha256, state, extracted_text, data_url_enc, error_message, expires_at
    ) VALUES (
      ${params.actor.schoolId}::uuid,
      ${params.actor.role},
      ${params.actor.localId},
      ${filename},
      ${mimeType},
      ${kind},
      ${rawBuf.length},
      ${sha256},
      ${initialState},
      ${extractedText},
      ${encryptedDataUrl},
      '',
      ${expiresAt.toISOString()}::timestamptz
    )
    RETURNING id, filename, mime_type, kind, size_bytes, sha256, state, expires_at
  `) as Array<Record<string, any>>;

  const r = rows[0];
  return {
    ok: true,
    session: {
      upload_id: String(r.id),
      filename: String(r.filename),
      mime_type: String(r.mime_type),
      kind: r.kind as "image" | "pdf" | "document",
      size_bytes: Number(r.size_bytes || 0),
      sha256: String(r.sha256 || ""),
      state: r.state as UploadSessionState,
      preview_available: Boolean(validatedDataUrlPayload || extractedText),
      expires_at: new Date(r.expires_at).toISOString(),
    },
  };
}

export async function completeDurableUploadSession(
  actor: PortalActor,
  uploadId: string
): Promise<{ ok: true; session: UploadSessionSummary } | { ok: false; code: string; error: string }> {
  await ensurePortalCopilotSchema();
  const cleanId = String(uploadId || "").trim();
  if (!UUID_RE.test(cleanId)) return { ok: false, code: "invalid_id", error: "Invalid upload ID." };
  const sql = getSql();
  const rows = (await sql`
    UPDATE portal_copilot_uploads
    SET state = CASE WHEN expires_at > NOW() THEN 'ready' ELSE 'expired' END,
        updated_at = NOW()
    WHERE id = ${cleanId}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    RETURNING id, filename, mime_type, kind, size_bytes, sha256, state, extracted_text, data_url_enc, error_message, expires_at
  `) as Array<Record<string, any>>;
  if (!rows.length) return { ok: false, code: "not_found", error: "Upload session not found." };
  const r = rows[0];
  if (r.state === "expired") return { ok: false, code: "expired", error: "Upload session expired. Upload the file again." };
  return {
    ok: true,
    session: {
      upload_id: String(r.id),
      filename: String(r.filename),
      mime_type: String(r.mime_type),
      kind: r.kind as "image" | "pdf" | "document",
      size_bytes: Number(r.size_bytes || 0),
      sha256: String(r.sha256 || ""),
      state: r.state as UploadSessionState,
      error_message: r.error_message ? String(r.error_message) : undefined,
      preview_available: Boolean(r.data_url_enc || r.extracted_text),
      expires_at: new Date(r.expires_at).toISOString(),
    },
  };
}

export async function getDurableUploadSession(
  actor: PortalActor,
  uploadId: string,
  includePreview = false
): Promise<
  | { ok: true; session: UploadSessionSummary; preview_data_url?: string; preview_text?: string }
  | { ok: false; code: string; error: string }
> {
  await ensurePortalCopilotSchema();
  const cleanId = String(uploadId || "").trim();
  if (!UUID_RE.test(cleanId)) return { ok: false, code: "invalid_id", error: "Invalid upload ID." };
  const sql = getSql();
  const rows = (await sql`
    SELECT id, filename, mime_type, kind, size_bytes, sha256, state, extracted_text, data_url_enc, error_message, expires_at
    FROM portal_copilot_uploads
    WHERE id = ${cleanId}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    LIMIT 1
  `) as Array<Record<string, any>>;
  if (!rows.length) return { ok: false, code: "not_found", error: "Upload not found." };
  const r = rows[0];
  const expired = new Date(r.expires_at).getTime() <= Date.now();
  const state: UploadSessionState = expired ? "expired" : (String(r.state || "failed") as UploadSessionState);
  const previewImgs = includePreview && !expired && r.data_url_enc ? decodeEncryptedDataUrls(String(r.data_url_enc)) : [];
  const previewDataUrl = previewImgs[0] || undefined;
  const previewText =
    includePreview && !expired && r.extracted_text ? String(r.extracted_text).slice(0, 6000) : undefined;
  return {
    ok: true,
    session: {
      upload_id: String(r.id),
      filename: String(r.filename),
      mime_type: String(r.mime_type),
      kind: r.kind as "image" | "pdf" | "document",
      size_bytes: Number(r.size_bytes || 0),
      sha256: String(r.sha256 || ""),
      state,
      error_message: r.error_message ? String(r.error_message) : undefined,
      preview_available: Boolean(r.data_url_enc || r.extracted_text),
      expires_at: new Date(r.expires_at).toISOString(),
    },
    preview_data_url: previewDataUrl,
    preview_text: previewText,
  };
}

export async function deleteDurableUploadSession(actor: PortalActor, uploadId: string): Promise<boolean> {
  await ensurePortalCopilotSchema();
  const cleanId = String(uploadId || "").trim();
  if (!UUID_RE.test(cleanId)) return false;
  const sql = getSql();
  const rows = (await sql`
    DELETE FROM portal_copilot_uploads
    WHERE id = ${cleanId}::uuid
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
    RETURNING id
  `) as Array<Record<string, any>>;
  return rows.length > 0;
}

/**
 * Atomically resolves opaque upload IDs supplied in `copilot-agent` requests.
 * Rejects foreign, duplicate, expired, or unready IDs.
 */
export async function resolveReadyUploadIdsForAgent(
  actor: PortalActor,
  rawIds: unknown
): Promise<ValidateAttachmentsResult> {
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    return { ok: true, attachments: [], images: [], combinedText: "", localQuestions: [], meta: [] };
  }
  const cleanIds = rawIds.map((v) => String(v || "").trim()).filter(Boolean);
  if (cleanIds.length > MAX_ATTACHMENTS) {
    return { ok: false, error: `You can attach up to ${MAX_ATTACHMENTS} files per message.` };
  }
  const uniqueIds = new Set(cleanIds);
  if (uniqueIds.size !== cleanIds.length) {
    return { ok: false, error: "Duplicate attachment references are not allowed." };
  }
  for (const id of cleanIds) {
    if (!UUID_RE.test(id)) {
      return { ok: false, error: "Invalid attachment reference." };
    }
  }

  await ensurePortalCopilotSchema();
  const sql = getSql();
  const rows = (await sql`
    SELECT id, filename, kind, size_bytes, state, extracted_text, data_url_enc, expires_at
    FROM portal_copilot_uploads
    WHERE id = ANY(${cleanIds}::uuid[])
      AND school_id = ${actor.schoolId}::uuid
      AND actor_role = ${actor.role}
      AND actor_local_id = ${actor.localId}
  `) as Array<Record<string, any>>;

  if (rows.length !== cleanIds.length) {
    return {
      ok: false,
      error: "One or more attached files are unavailable or do not belong to your account.",
    };
  }

  const byId = new Map(rows.map((r) => [String(r.id), r]));
  const attachments: ValidatedAttachment[] = [];
  const allImages: string[] = [];
  const textParts: string[] = [];
  const allLocalQuestions: Array<Record<string, unknown>> = [];
  const meta: AttachmentMetaSummary[] = [];

  for (const id of cleanIds) {
    const r = byId.get(id)!;
    if (String(r.state) !== "ready" || new Date(r.expires_at).getTime() <= Date.now()) {
      return {
        ok: false,
        error: `Attachment '${String(r.filename || "file")}' is not ready. Wait for upload verification or re-upload it.`,
      };
    }
    const filename = sanitizeFilename(r.filename);
    const kind = (r.kind === "image" || r.kind === "pdf" ? r.kind : "document") as "image" | "pdf" | "document";
    const decodedImgs = r.data_url_enc ? decodeEncryptedDataUrls(String(r.data_url_enc)) : [];
    const images: string[] = [];
    for (const img of decodedImgs) {
      if (allImages.length >= MAX_VISION_IMAGES) break;
      images.push(img);
      allImages.push(img);
    }
    const extracted = String(r.extracted_text || "").trim().slice(0, MAX_EXTRACTED_CHARS);
    if (extracted) {
      textParts.push(`--- File: ${filename} ---\n${extracted}`);
    }

    const structured = extracted ? parseStructuredQuestionsFromText(extracted) : { questions: [], confidence: 0, needsAiRescue: true };
    const localQs = structured.questions.slice(0, 100).map((q) => ({
      section: q.section,
      question: q.question,
      option1: q.option1,
      option2: q.option2,
      option3: q.option3,
      option4: q.option4,
      answer: q.answer,
      answer_detected: q.answer_detected,
      explanation: q.explanation,
      mandatory: q.mandatory,
    }));
    allLocalQuestions.push(...localQs);

    const hasMissingAnswers = localQs.some((q) => !q.answer_detected);
    const needsAiRescue = localQs.length === 0 || (images.length > 0 && extracted.length < 40) || hasMissingAnswers;

    attachments.push({
      kind,
      filename,
      size_bytes: Number(r.size_bytes || 0),
      extracted_text: extracted,
      images,
      local_questions: localQs,
      needs_ai_rescue: needsAiRescue,
    });
    meta.push({
      kind,
      filename,
      size_bytes: Number(r.size_bytes || 0),
      question_count: localQs.length,
      image_count: images.length,
    });
  }

  return {
    ok: true,
    attachments,
    images: allImages.slice(0, MAX_VISION_IMAGES),
    combinedText: textParts.join("\n\n").slice(0, MAX_EXTRACTED_CHARS),
    localQuestions: deduplicateExtractedQuestions(allLocalQuestions).slice(0, 100),
    meta,
  };
}
