import { Linking, Platform } from 'react-native';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { runWithExternalIntent } from '../components/system/externalIntent';

export function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizePrintableHtml(html: string): string {
  return String(html ?? '')
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<(iframe|object|embed|applet|base|meta)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<(iframe|object|embed|applet|base|meta)\b[^>]*\/?>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/(href|src|action)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*'|javascript:[^\s>]+)/gi, '$1="#"');
}

export function isSafeExternalUrl(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export async function openSafeExternalUrl(rawUrl?: string | null): Promise<boolean> {
  const safe = isSafeExternalUrl(rawUrl);
  if (!safe) return false;
  try {
    await Linking.openURL(safe);
    return true;
  } catch {
    return false;
  }
}

export async function printHtmlDocument(
  html: string,
  options?: { dialogTitle?: string; shareOnNative?: boolean }
): Promise<void> {
  const safeHtml = sanitizePrintableHtml(html);
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    await new Promise<void>((resolve, reject) => {
      const iframe = document.createElement('iframe');
      iframe.setAttribute('aria-hidden', 'true');
      iframe.style.position = 'fixed';
      iframe.style.width = '0';
      iframe.style.height = '0';
      iframe.style.border = '0';
      iframe.style.opacity = '0';
      iframe.style.pointerEvents = 'none';

      let cleaned = false;
      const cleanup = () => {
        if (cleaned) return;
        cleaned = true;
        try {
          iframe.remove();
        } catch {
          // Ignore DOM cleanup failure
        }
      };

      const fallbackTimer = setTimeout(cleanup, 60000);
      iframe.onload = () => {
        try {
          const win = iframe.contentWindow;
          if (!win) {
            clearTimeout(fallbackTimer);
            cleanup();
            reject(new Error('Print frame unavailable.'));
            return;
          }
          const onAfterPrint = () => {
            clearTimeout(fallbackTimer);
            cleanup();
          };
          win.addEventListener?.('afterprint', onAfterPrint, { once: true });
          win.focus();
          win.print();
          resolve();
        } catch (err) {
          clearTimeout(fallbackTimer);
          cleanup();
          reject(err);
        }
      };
      iframe.srcdoc = safeHtml;
      document.body.appendChild(iframe);
    });
    return;
  }

  await runWithExternalIntent(async () => {
    if (options?.shareOnNative) {
      const { uri } = await Print.printToFileAsync({ html: safeHtml });
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(uri, {
          mimeType: 'application/pdf',
          dialogTitle: options.dialogTitle || 'Document',
        });
        return;
      }
    }
    await Print.printAsync({ html: safeHtml });
  });
}
