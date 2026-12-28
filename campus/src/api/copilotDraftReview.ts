import type { CopilotVisualBlock } from './types';

// Never mount an entire generated exam on Android's UI thread.
export const REVIEW_PAGE_SIZE = 4;
export function reviewPage<T>(rows: T[], page: number) {
  const pages = Math.max(1, Math.ceil(rows.length / REVIEW_PAGE_SIZE));
  const current = Math.max(0, Math.min(pages - 1, Math.floor(page) || 0));
  const start = current * REVIEW_PAGE_SIZE;
  return { pages, current, start, items: rows.slice(start, start + REVIEW_PAGE_SIZE) };
}

export function metadataOnly(prompt: string) {
  const text = prompt.split('\n\nQuoted context:')[0].toLowerCase();
  if (!/\b(?:change|edit|set|update|rename|switch|adjust)\b/.test(text) ||
      !/\b(?:duration|time limit|title|name|topic|subject)\b/.test(text)) return false;
  // "Don't add questions" is still edit-only; only an affirmative generation request authorizes a batch.
  const affirmative = text.replace(/\b(?:do not|don't|without|no need to|never)\s+(?:adding|generating|add|generate|create|write|insert|include)\b[^,;.!?]*/g, '');
  return !/\b(?:add|generate|create|write|insert|include|give|prepare|produce|make|build|draft|rewrite|replace|revise|regenerate|convert)\b[^.?!;]{0,140}\b(?:questions?|mcqs?|items?)\b|\b(?:questions?|mcqs?)\s+to\s+add\b|\b(?:add|generate|write|insert)\s+(?:another\s+)?\d+\b/.test(affirmative);
}

const label = (v: unknown) => typeof v === 'string' || typeof v === 'number' ? String(v) : '';
const number = (v: unknown) => typeof v === 'number' || (typeof v === 'string' && v.trim()) ? Number(v) : NaN;
export function safeChart(raw: any): CopilotVisualBlock | null {
  if (!Array.isArray(raw?.rows)) return null;
  const rows: NonNullable<CopilotVisualBlock['rows']> = [];
  for (const item of raw.rows.slice(0,8)) {
    const value = number(item?.value), max = number(item?.max);
    if (!label(item?.label) || !Number.isFinite(value)) continue;
    rows.push({ label: label(item.label), value, ...(Number.isFinite(max) && max > 0 ? {max}: {}) });
  }
  return rows.length ? {type:'bar_chart', title:label(raw.title),unit:label(raw.unit),rows}:null;
}
