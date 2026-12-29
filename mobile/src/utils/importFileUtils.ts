export const MAX_CLIENT_UPLOAD_BYTES = 3_200_000;

export function isImageImportFile(name: string, mime?: string): boolean {
  const m = String(mime || '').toLowerCase();
  const n = String(name || '').toLowerCase();
  return (
    m.startsWith('image/') ||
    /\.(png|jpe?g|webp|heic|heif)$/i.test(n)
  );
}

export function isBinaryImportFile(name: string, mime?: string): boolean {
  if (isImageImportFile(name, mime)) return true;
  const m = String(mime || '').toLowerCase();
  const n = String(name || '').toLowerCase();
  return (
    n.endsWith('.docx') ||
    n.endsWith('.pdf') ||
    n.endsWith('.xlsx') ||
    m.includes('wordprocessingml') ||
    m.includes('spreadsheetml') ||
    m.includes('pdf')
  );
}

export function isSupportedCopilotAttachment(name: string, mime?: string): boolean {
  if (isImageImportFile(name, mime)) return true;
  const m = String(mime || '').toLowerCase();
  const n = String(name || '').toLowerCase();
  return (
    n.endsWith('.pdf') ||
    n.endsWith('.docx') ||
    n.endsWith('.xlsx') ||
    n.endsWith('.csv') ||
    n.endsWith('.txt') ||
    n.endsWith('.md') ||
    n.endsWith('.json') ||
    n.endsWith('.rtf') ||
    m === 'application/pdf' ||
    m.includes('wordprocessingml') ||
    m.includes('spreadsheetml') ||
    m.startsWith('text/') ||
    m === 'application/json' ||
    m === 'application/csv' ||
    m === 'application/rtf' ||
    m === 'application/vnd.ms-excel'
  );
}

export function cleanBase64String(raw: string): string {
  const stripped = String(raw || '').trim();
  const body = stripped.includes(',') && stripped.startsWith('data:')
    ? stripped.slice(stripped.indexOf(',') + 1)
    : stripped;
  return body.replace(/\s+/g, '');
}

export function cleanBase64ImageDataUrl(base64OrDataUrl: string, fallbackMime = 'image/jpeg'): string {
  const raw = String(base64OrDataUrl || '').trim();
  if (!raw) return '';
  const dataPrefixMatch = raw.match(/^data:image\/(png|jpeg|jpg|webp);base64,([\s\S]+)$/i);
  if (dataPrefixMatch) {
    const sub = dataPrefixMatch[1].toLowerCase() === 'jpg' ? 'jpeg' : dataPrefixMatch[1].toLowerCase();
    return `data:image/${sub};base64,${dataPrefixMatch[2].replace(/\s+/g, '')}`;
  }
  const cleanB64 = cleanBase64String(raw);
  if (!cleanB64) return '';
  let mime = fallbackMime.toLowerCase() === 'image/jpg' ? 'image/jpeg' : fallbackMime.toLowerCase();
  if (cleanB64.startsWith('/9j/')) mime = 'image/jpeg';
  else if (cleanB64.startsWith('iVBORw0KGgo')) mime = 'image/png';
  else if (cleanB64.startsWith('UklGR')) mime = 'image/webp';
  return `data:${mime};base64,${cleanB64}`;
}

export function base64ByteSize(b64: string): number {
  const clean = cleanBase64String(b64);
  if (!clean) return 0;
  return Math.floor(clean.length * 0.75) - (clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0);
}

export function readBlobAsBase64(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const str = String(reader.result || '');
      const idx = str.indexOf(',');
      resolve(cleanBase64String(idx >= 0 ? str.slice(idx + 1) : str));
    };
    reader.onerror = () => reject(new Error('Could not read file.'));
    reader.readAsDataURL(blob);
  });
}

export async function readWebUriAsBase64(uri: string, webFile?: Blob | null): Promise<string> {
  if (webFile && typeof FileReader !== 'undefined') {
    return readBlobAsBase64(webFile);
  }
  const clean = String(uri || '').trim();
  if (!clean) return '';
  if (clean.startsWith('data:')) {
    return cleanBase64String(clean);
  }
  if (typeof fetch !== 'undefined') {
    const res = await fetch(clean);
    if (!res.ok) throw new Error('Could not read selected file.');
    const blob = await res.blob();
    return readBlobAsBase64(blob);
  }
  return '';
}

export async function readWebUriAsText(uri: string, webFile?: Blob | null): Promise<string> {
  if (webFile && typeof (webFile as Blob).text === 'function') {
    return await webFile.text();
  }
  const clean = String(uri || '').trim();
  if (!clean) return '';
  if (clean.startsWith('data:')) {
    const b64 = cleanBase64String(clean);
    if (typeof atob === 'function') return atob(b64);
  }
  if (typeof fetch !== 'undefined') {
    const res = await fetch(clean);
    if (!res.ok) throw new Error('Could not read selected file.');
    return await res.text();
  }
  return '';
}
