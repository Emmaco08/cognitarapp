import type { CopilotUploadAttachment } from './types';

export const uploadLimit = 3_200_000;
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
  const clean = String(base64 || '').replace(/\s+/g, '');
  if (clean.startsWith('/9j/')) return 'image/jpeg';
  if (clean.startsWith('iVBORw0KGgo')) return 'image/png';
  if (clean.startsWith('UklGR')) return 'image/webp';
  return null;
}

// Empty uploads without /scan default to visual/document description so ordinary
// visual Q&A does not accidentally trigger extraction. Explicit negative prompts
// ("do not extract questions") stay on the general vision branch, while direct
// requests to add/import/create questions or exams pass through unmodified.
export function attachmentRequest(message: string, photo: boolean, tool?: string | null) {
  const text = message.trim();
  if (!text) {
    if (tool === 'scan') return 'Extract the existing questions in this file for review.';
    return photo
      ? 'Describe what you can see in the image. Read any clear text, flag anything uncertain and ask what I would like to do next.'
      : 'Summarise the readable content of this file. Tell me if you cannot read it.';
  }
  return text;
}
