import type { CopilotUploadAttachment } from './types';

export const uploadLimit = 2_400_000;
type Attachment = Pick<CopilotUploadAttachment, 'state' | 'progress' | 'error_message'>;
export function uploadStatus(item: Attachment) {
  switch (item.state) {
    case 'preparing': return 'Preparing file…';
    case 'uploading': return item.progress > 0 ? 'Uploading · ' + item.progress + '%' : 'Uploading…';
    case 'checking': return 'Checking file…';
    case 'ready': return 'Ready';
    default: return item.error_message || 'Upload failed. Try again.';
  }
}

export function imageMime(base64: string) {
  // Android may report the original HEIC or PNG type after exporting as JPEG.
  if (base64.startsWith('/9j/')) return 'image/jpeg';
  if (base64.startsWith('iVBORw0KGgo')) return 'image/png';
  if (base64.startsWith('UklGR')) return 'image/webp';
  return null;
}

// The current portal defaults empty uploads to MCQ extraction and treats
// "make" + "questions" as importing *existing* items. Preserve explicit
// extraction; route new drafting and ordinary visual Q&A to the vision agent.
const trigger = /\b(?:add|import|extract|load|insert|create|generate|convert|turn|put|save|push|parse|make)\b/i;
const examTarget = /\b(?:questions?|exam|quiz|test|bank|section|mcq|multiple[\s-]?choice|assessment|paper)\b/i;
export function attachmentRequest(message: string, photo: boolean, tool?: string | null) {
  const text = message.trim();
  if (!text) {
    if (tool === 'scan') return 'Extract the existing questions in this file for review.';
    return photo
      ? 'Describe what you can see in the image. Read any clear text, flag anything uncertain and ask what I would like to do next.'
      : 'Summarise the readable content of this file. Tell me if you cannot read it.';
  }
  if (!photo || !trigger.test(text) || !examTarget.test(text)) return text;
  const noImport = /\b(?:do not|don['’]t|never|without|no need to)\s+(?:extract(?:ing)?|import(?:ing)?|creat(?:e|ing)|generat(?:e|ing)|mak(?:e|ing)|turn(?:ing)?|convert(?:ing)?)\b/i;
  const draft = /\b(?:make|create|generate)\b.{0,55}\b(?:questions?|quiz|exam|assessment|test|mcqs?)\b|\b(?:turn|convert)\b.{0,55}\binto\b.{0,28}\b(?:questions?|quiz|exam|assessment|test|mcqs?)\b/i;
  if (noImport.test(text)) {
    return text.replace(/\b(?:extract|import|create|generate|make|turn|convert)\b/gi, verb => ({
      extract:'transcribe', import:'transfer', create:'draft', generate:'draft', make:'draft',
      turn:'transform', convert:'transform',
    })[verb.toLowerCase()] || verb);
  }
  if (draft.test(text) && !/\b(?:extract|import|existing|printed|verbatim|transcribe)\b/i.test(text)) {
    const request = text.replace(/\b(?:make|create|generate)\b/ig, 'draft').replace(/\b(?:turn|convert)\b/ig, 'transform');
    const clarified = request + '\nUse the image as source material for original items. Keep the draft for review.';
    return clarified.length <= 1500 ? clarified : request;
  }
  return text;
}
