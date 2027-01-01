/**
 * Hardened Multimodal Attachment Validator for Online Cloud Portal & HQ Relay.
 *
 * Security invariants:
 * - Decodes base64 data URLs and verifies raw magic bytes (PNG, JPEG, WEBP). Rejects SVG/HTML/polyglots.
 * - Enforces attachment count (<= 5), vision image count (<= 5), and strict total payload byte caps
 *   (4.0 MB for Online Portal under Vercel Hobby's 4.5 MB limit; 2.5 MB for HQ Relay).
 * - Sanitizes relayed actor profiles with an explicit field allowlist.
 */

import { extractDocumentFromBase64, parseStructuredQuestionsFromText } from "./document-extract";
import { resolveAiAnswerLetter } from "./ai-question-parser";

export interface ValidatedAttachment {
  kind: "image" | "document" | "pdf";
  filename: string;
  size_bytes: number;
  extracted_text: string;
  images: string[];
  local_questions: Array<Record<string, unknown>>;
  needs_ai_rescue: boolean;
}

export interface AttachmentMetaSummary {
  kind: "image" | "document" | "pdf";
  filename: string;
  size_bytes: number;
  question_count: number;
  image_count: number;
}

export type ValidateAttachmentsResult =
  | {
      ok: true;
      attachments: ValidatedAttachment[];
      images: string[];
      combinedText: string;
      localQuestions: Array<Record<string, unknown>>;
      meta: AttachmentMetaSummary[];
    }
  | {
      ok: false;
      error: string;
    };

export const MAX_ATTACHMENTS = 5;
export const MAX_VISION_IMAGES = 5;
const MAX_SINGLE_IMAGE_BYTES = 3_200_000;
const MAX_EXTRACTED_TEXT_CHARS = 24000;
const DATA_URL_RE = /^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=\s]+)$/i;

const IMPORT_VERB_RE = /\b(add|import|extract|load|insert|create|generate|convert|turn|put|save|push|parse|make|upload|build|set\s+up|draft|transform)\b/i;
const IMPORT_TARGET_RE = /\b(question|questions|exam|quiz|test|bank|section|mcq|multiple[\s-]?choice|assessment|paper)\b/i;
const NON_IMPORT_NOUN_RE = /\b(summary|summarize|summarise|explanation|explain|study\s+guide|notes|outline|review|translation|translate|brief|letter|email|report)\b/i;
const NO_IMPORT_RE = /\b(?:do\s+not|don['’]t|never|without|no\s+need\s+to)\s+(?:extract|import|add|create|make|draft|turn|convert|transform)\b/i;
const QA_ONLY_RE = /\b(solve|explain|summarize|summarise|answer\s+(?:this|question\s*\d+|#\d+)|what\s+does|describe|read\s+this|check\s+this|help\s+me\s+understand)\b/i;

export function sanitizeFilename(raw: unknown): string {
  const base = String(raw || "upload")
    .replace(/\\/g, "/")
    .split("/")
    .pop() || "upload";
  const clean = base.replace(/[^a-zA-Z0-9._ -]/g, "_").replace(/^[ .]+|[ .]+$/g, "");
  return clean.slice(0, 120) || "upload";
}

function sniffImageMagic(buf: Buffer): "png" | "jpeg" | "webp" | null {
  if (!buf || buf.length < 12) return null;
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return "png";
  }
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return "jpeg";
  }
  if (
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return "webp";
  }
  return null;
}

export function validateDataUrlImage(raw: unknown): { ok: true; dataUrl: string } | { ok: false; error: string } {
  const s = String(raw || "").trim();
  const m = DATA_URL_RE.exec(s);
  if (!m) {
    return { ok: false, error: "Invalid image format. Upload a PNG, JPG, or WEBP image." };
  }
  const rawSubtype = m[1].toLowerCase();
  const b64 = m[2].replace(/\s+/g, "");
  if (!b64 || b64.length % 4 === 1) {
    return { ok: false, error: "Malformed image encoding." };
  }
  const buf = Buffer.from(b64, "base64");
  if (!buf.length) {
    return { ok: false, error: "Empty image data." };
  }
  if (buf.length > MAX_SINGLE_IMAGE_BYTES) {
    return { ok: false, error: "Image is too large after compression." };
  }
  const sniffed = sniffImageMagic(buf);
  if (!sniffed) {
    return { ok: false, error: "Image header verification failed. Disguised or unsupported files are blocked." };
  }
  const normalizedSubtype = rawSubtype === "jpg" ? "jpeg" : sniffed;
  return { ok: true, dataUrl: `data:image/${normalizedSubtype};base64,${b64}` };
}

export function validateOnlineAttachments(raw: unknown, maxTotalBytes = 4_000_000): ValidateAttachmentsResult {
  if (raw == null || (Array.isArray(raw) && raw.length === 0)) {
    return { ok: true, attachments: [], images: [], combinedText: "", localQuestions: [], meta: [] };
  }
  if (!Array.isArray(raw)) {
    return { ok: false, error: "Attachments must be an array." };
  }
  if (raw.length > MAX_ATTACHMENTS) {
    return { ok: false, error: `You can attach up to ${MAX_ATTACHMENTS} files per message.` };
  }

  const attachments: ValidatedAttachment[] = [];
  const allImages: string[] = [];
  const textParts: string[] = [];
  const localQuestions: Array<Record<string, unknown>> = [];
  const meta: AttachmentMetaSummary[] = [];
  let totalBytes = 0;

  for (const item of raw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      return { ok: false, error: "Invalid attachment object." };
    }
    const obj = item as Record<string, unknown>;
    const rawKind = String(obj.kind || "document").trim().toLowerCase();
    const filename = sanitizeFilename(obj.filename ?? obj.name);
    const kind: "image" | "document" | "pdf" =
      rawKind === "image"
        ? "image"
        : rawKind === "pdf" || filename.toLowerCase().endsWith(".pdf")
          ? "pdf"
          : "document";
    let rawText = String(obj.extracted_text ?? obj.text ?? "").trim();
    const fileBase64 = typeof obj.file_base64 === "string" ? obj.file_base64.trim() : "";
    let extractedDocImages: string[] = [];
    let extractedDocQuestions: Array<Record<string, unknown>> = [];
    if (!rawText && fileBase64) {
      const approxB64Bytes = Math.floor((fileBase64.length * 3) / 4);
      if (approxB64Bytes > maxTotalBytes || totalBytes + approxB64Bytes > maxTotalBytes) {
        return { ok: false, error: "Attachment payload exceeds the maximum size limit." };
      }
      const doc = extractDocumentFromBase64(fileBase64, filename);
      rawText = doc.text;
      extractedDocImages = doc.images;
      extractedDocQuestions = doc.structuredQuestions as unknown as Array<Record<string, unknown>>;
      totalBytes += approxB64Bytes;
    }
    const rawTextBytes = Buffer.byteLength(rawText, "utf8");
    if (rawTextBytes > maxTotalBytes || totalBytes + rawTextBytes > maxTotalBytes) {
      return { ok: false, error: "Attachment payload exceeds the maximum size limit." };
    }
    const extractedText = rawText.slice(0, MAX_EXTRACTED_TEXT_CHARS);
    totalBytes += rawTextBytes;

    const rawImgs = Array.isArray(obj.images) && obj.images.length > 0 ? obj.images : extractedDocImages;
    const validImgs: string[] = [];
    for (const rawImg of rawImgs) {
      if (allImages.length >= MAX_VISION_IMAGES) break;
      const check = validateDataUrlImage(rawImg);
      if (!check.ok) {
        return { ok: false, error: check.error };
      }
      totalBytes += check.dataUrl.length;
      validImgs.push(check.dataUrl);
      allImages.push(check.dataUrl);
    }

    const rawQs =
      Array.isArray(obj.local_questions) && obj.local_questions.length > 0
        ? obj.local_questions
        : extractedDocQuestions.length > 0
          ? extractedDocQuestions
          : extractedText
            ? (parseStructuredQuestionsFromText(extractedText).questions as unknown as Array<Record<string, unknown>>)
            : [];
    const cleanQs: Array<Record<string, unknown>> = [];
    for (const rq of rawQs.slice(0, 100)) {
      if (!rq || typeof rq !== "object" || Array.isArray(rq)) continue;
      const qObj = rq as Record<string, unknown>;
      const qTxt = String(qObj.question || qObj.question_text || "").trim();
      const o1 = String(qObj.option1 || qObj.option_a || "").trim();
      const o2 = String(qObj.option2 || qObj.option_b || "").trim();
      if (!qTxt || (!o1 && !o2)) continue;
      const o3 = String(qObj.option3 || qObj.option_c || "").trim().slice(0, 600);
      const o4 = String(qObj.option4 || qObj.option_d || "").trim().slice(0, 600);
      cleanQs.push({
        section: String(qObj.section || qObj.section_name || "Section A").trim().slice(0, 80) || "Section A",
        question: qTxt.slice(0, 2000),
        option1: o1.slice(0, 600),
        option2: o2.slice(0, 600),
        option3: o3,
        option4: o4,
        answer: resolveAiAnswerLetter(qObj.answer ?? qObj.correct_option ?? "A", o1, o2, o3, o4),
        answer_detected: qObj.answer_detected !== false,
        explanation: String(qObj.explanation || "").trim().slice(0, 1000),
        mandatory: Boolean(qObj.mandatory),
      });
    }
    totalBytes += Buffer.byteLength(JSON.stringify(cleanQs), "utf8");
    if (totalBytes > maxTotalBytes) {
      return { ok: false, error: "Combined attachments exceed the maximum request size limit." };
    }

    if (extractedText) {
      textParts.push(`--- File: ${filename} ---\n${extractedText}`);
    }
    localQuestions.push(...cleanQs);

    const sizeBytes = Number(obj.size_bytes) > 0 ? Number(obj.size_bytes) : Buffer.byteLength(extractedText, "utf8");
    const inferredNeedsAi =
      obj.needs_ai_rescue !== undefined
        ? Boolean(obj.needs_ai_rescue)
        : cleanQs.length === 0 || cleanQs.some((q) => q.answer_detected === false);
    attachments.push({
      kind,
      filename,
      size_bytes: Math.min(10_000_000, Math.max(0, Math.floor(sizeBytes))),
      extracted_text: extractedText,
      images: validImgs,
      local_questions: cleanQs,
      needs_ai_rescue: inferredNeedsAi,
    });
    meta.push({
      kind,
      filename,
      size_bytes: Math.min(10_000_000, Math.max(0, Math.floor(sizeBytes))),
      question_count: cleanQs.length,
      image_count: validImgs.length,
    });
  }

  const dedupedLocal = deduplicateExtractedQuestions(localQuestions);
  return {
    ok: true,
    attachments,
    images: allImages.slice(0, MAX_VISION_IMAGES),
    combinedText: textParts.join("\n\n").slice(0, MAX_EXTRACTED_TEXT_CHARS),
    localQuestions: dedupedLocal.slice(0, 100),
    meta,
  };
}

function normalizeStemKey(text: unknown): string {
  return String(text || "")
    .trim()
    .toLowerCase()
    .replace(/^(?:q(?:uestion)?\s*)?\d+\s*[.):\-]\s*/, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function questionCompleteness(q: Record<string, unknown>): [number, number, number] {
  const opts = ["option1", "option2", "option3", "option4"].filter((k) => String(q[k] || "").trim().length > 0).length;
  const hasAns = String(q.answer || "").trim().length > 0 ? 1 : 0;
  const stemLen = String(q.question || "").trim().length;
  return [opts, hasAns, stemLen];
}

function isBetterQuestion(a: [number, number, number], b: [number, number, number]): boolean {
  if (a[0] !== b[0]) return a[0] > b[0];
  if (a[1] !== b[1]) return a[1] > b[1];
  return a[2] > b[2];
}

export function deduplicateExtractedQuestions(questions: Array<Record<string, unknown>>): Array<Record<string, unknown>> {
  if (!Array.isArray(questions)) return [];
  const ordered: Array<Record<string, unknown>> = [];
  const idxByKey = new Map<string, number>();
  for (const item of questions) {
    if (!item || typeof item !== "object") continue;
    const key = normalizeStemKey(item.question);
    if (!key) continue;
    const prevIdx = idxByKey.get(key);
    if (prevIdx !== undefined) {
      if (isBetterQuestion(questionCompleteness(item), questionCompleteness(ordered[prevIdx]))) {
        ordered[prevIdx] = item;
      }
    } else {
      idxByKey.set(key, ordered.length);
      ordered.push(item);
    }
  }
  return ordered;
}

export function isQuestionImportIntent(message: string, attachments: ValidatedAttachment[]): boolean {
  if (!attachments.length) return false;
  const msg = String(message || "").trim();
  if (!msg) return true;
  if (NO_IMPORT_RE.test(msg)) return false;
  const hasVerb = IMPORT_VERB_RE.test(msg);
  const hasTarget = IMPORT_TARGET_RE.test(msg);
  if (hasVerb && hasTarget) return true;
  if (QA_ONLY_RE.test(msg) && !hasVerb) return false;
  if (hasVerb && !NON_IMPORT_NOUN_RE.test(msg)) return true;
  if (attachments.some((a) => a.local_questions.length > 0) && hasVerb) return true;
  return false;
}

export function sanitizeRelayedActorProfile(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const p = raw as Record<string, unknown>;
  const strList = (val: unknown, max = 16): string[] =>
    Array.isArray(val)
      ? val
          .map((x) => String(x || "").trim().slice(0, 60))
          .filter(Boolean)
          .slice(0, max)
      : [];

  const rawGrants = Array.isArray(p.ce_grants) ? p.ce_grants : [];
  const ceGrants = rawGrants
    .slice(0, 25)
    .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === "object"))
    .map((g) => {
      const lvl = String(g.permission_level ?? g.access_level ?? "").trim().toLowerCase();
      const rawEid = g.ce_exam_id !== undefined ? g.ce_exam_id : g.ce_exam_local_id;
      const eid =
        rawEid === null || rawEid === undefined || rawEid === ""
          ? null
          : Number.isInteger(Number(rawEid)) && Number(rawEid) > 0
            ? Number(rawEid)
            : null;
      return {
        ce_exam_id: eid,
        permission_level:
          lvl === "full_access" || lvl === "exam_manager" || lvl === "questions_only" ? lvl : "questions_only",
      };
    });

  const rawRegSubjs = Array.isArray(p.registered_subjects) ? p.registered_subjects : [];
  const registeredSubjects = rawRegSubjs
    .slice(0, 40)
    .map((s) =>
      typeof s === "string"
        ? s.trim().slice(0, 60)
        : s && typeof s === "object"
          ? String((s as Record<string, unknown>).name || "").trim().slice(0, 60)
          : ""
    )
    .filter(Boolean);

  const rawExams = Array.isArray(p.accessible_exams) ? p.accessible_exams : [];
  const accessibleExams = rawExams
    .slice(0, 15)
    .filter((e): e is Record<string, unknown> => Boolean(e && typeof e === "object"))
    .map((e) => ({
      id: Number.isInteger(Number(e.id)) && Number(e.id) > 0 ? Number(e.id) : null,
      name: String(e.name || "").trim().slice(0, 80),
      class_name: String(e.class_name || e.class || "").trim().slice(0, 40),
      active: Boolean(e.active),
      access_role: String(e.access_role || "").trim().slice(0, 24),
    }));

  const rawCeExams = Array.isArray(p.accessible_ce_exams) ? p.accessible_ce_exams : [];
  const accessibleCeExams = rawCeExams
    .slice(0, 15)
    .filter((c): c is Record<string, unknown> => Boolean(c && typeof c === "object"))
    .map((c) => ({
      id: Number.isInteger(Number(c.id)) && Number(c.id) > 0 ? Number(c.id) : null,
      name: String(c.name || "").trim().slice(0, 80),
      target_class: String(c.target_class || c.class_name || "").trim().slice(0, 40),
      active: Boolean(c.active),
    }));

  const rawRegMode = String(p.teacher_student_registration_mode || "disabled").trim().toLowerCase();
  const regMode =
    rawRegMode === "pending_approval" || rawRegMode === "direct_approve" ? rawRegMode : "disabled";

  return {
    role: String(p.role || "").toLowerCase() === "admin" ? "admin" : "teacher",
    display_name: String(p.display_name || "").trim().slice(0, 80),
    first_name: String(p.first_name || "").trim().slice(0, 40),
    school_name: String(p.school_name || "").trim().slice(0, 100),
    current_term: String(p.current_term || "").trim().slice(0, 40),
    academic_session: String(p.academic_session || p.current_session || "").trim().slice(0, 40),
    assigned_classes: strList(p.assigned_classes, 16),
    is_form_teacher: Boolean(p.is_form_teacher ?? String(p.form_class || "").trim()),
    form_class: String(p.form_class || "").trim().slice(0, 40),
    subjects: strList(p.subjects, 16),
    registered_subjects: registeredSubjects,
    teacher_student_registration_mode: regMode,
    can_register_students: Boolean(p.can_register_students ?? regMode !== "disabled"),
    ce_grants: ceGrants,
    exam_count: Math.max(0, Math.min(10000, Number(p.exam_count || 0) || 0)),
    active_exam_count: Math.max(0, Math.min(10000, Number(p.active_exam_count || 0) || 0)),
    pending_approvals_count: Math.max(
      0,
      Math.min(10000, Number(p.pending_approvals_count ?? p.pending_approvals ?? 0) || 0)
    ),
    accessible_exams: accessibleExams,
    accessible_ce_exams: accessibleCeExams,
  };
}
