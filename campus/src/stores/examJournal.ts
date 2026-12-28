import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { PortalUser, SchoolSummary } from '../api/types';

const LEGACY_KEY = 'ct-mobile-v11-active-sitting';
const native = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const pageSize = 1700;
const maxPages = 128;
const validId = (id: string) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);

export interface ExamDraft {
  attemptId: string;
  examId: number;
  pendingAnswers: Record<string, string>;
  flagged: Array<number | string>;
  cursorId?: number | string;
  warningsCount: number;
  idempotencyKey: string;
}

export function studentScope(user: PortalUser | null, school: SchoolSummary | null, portal: string) {
  if (user?.role !== 'student' || !Number.isSafeInteger(user.id) || user.id <= 0 ||
      !user.username?.trim() || !user.school_code?.trim() ||
      (school && school.school_code !== user.school_code)) return null;
  const legacy = [LEGACY_KEY, user.school_code.toUpperCase(), user.username.toLowerCase(), user.id]
    .map(part => encodeURIComponent(part)).join(':');
  const owner = JSON.stringify([portal, user.school_code, user.role, user.id, user.username.trim()]);
  // The lookup key is not authorization: compare the entire identity inside
  // the protected record. No student names or answer data in the plain index.
  let index = 0;
  for (let i = 0; i < owner.length; i++) index = Math.imul(31, index) + owner.charCodeAt(i) | 0;
  return { owner, legacy, portal, key: 'ct.sitting.2.' + (index >>> 0).toString(36) };
}

type Scope = NonNullable<ReturnType<typeof studentScope>>;
type Index = { slot: number; count: number };

// Native: only the opaque current-attempt pointer and page index are in
// AsyncStorage. Web previews use sessionStorage scoped to this tab.
const metadata = Platform.OS === 'web' ? {
  getItem: async (key: string) => window.sessionStorage.getItem(key),
  setItem: async (key: string, value: string) => window.sessionStorage.setItem(key, value),
  removeItem: async (key: string) => window.sessionStorage.removeItem(key),
} : AsyncStorage;
const read = async (key: string) => Platform.OS === 'web'
  ? window.sessionStorage.getItem(key) : SecureStore.getItemAsync(key, native);
const write = async (key: string, value: string) => {
  if (Platform.OS === 'web') window.sessionStorage.setItem(key, value);
  else await SecureStore.setItemAsync(key, value, native);
};
const remove = async (key: string) => {
  if (Platform.OS === 'web') window.sessionStorage.removeItem(key);
  else await SecureStore.deleteItemAsync(key, native);
};

async function indexFor(key: string): Promise<Index | null> {
  const raw = await metadata.getItem(key);
  if (!raw) return null;
  const index = JSON.parse(raw);
  if (![0, 1].includes(index?.slot) || !Number.isInteger(index.count) || index.count < 1 ||
      index.count > maxPages) throw new Error('Saved exam index is unreadable.');
  return index;
}

async function removePages(key: string, index: Index) {
  for (let i = 0; i < index.count; i++) {
    await remove(key + '.' + index.slot + '.' + i).catch(() => {});
  }
}

function asDraft(value: any, id: string): ExamDraft {
  if (!value || value.attemptId !== id || typeof value.idempotencyKey !== 'string' ||
      !value.idempotencyKey || !Number.isSafeInteger(value.examId) || value.examId <= 0 ||
      !Array.isArray(value.flagged) || !value.flagged.every((v: unknown) => typeof v === 'string' || typeof v === 'number') ||
      !Number.isSafeInteger(value.warningsCount) || value.warningsCount < 0 ||
      typeof value.pendingAnswers !== 'object' || !value.pendingAnswers || Array.isArray(value.pendingAnswers) ||
      !Object.values(value.pendingAnswers).every(v => typeof v === 'string')) {
    throw new Error('Saved answers could not be verified.');
  }
  return value as ExamDraft;
}

export async function readDraft(scope: Scope, attemptId?: string, serverConfirmed = false): Promise<ExamDraft | null> {
  const id = attemptId || await metadata.getItem(scope.key) || await AsyncStorage.getItem(scope.legacy);
  if (!id || !validId(id)) return null;
  const key = scope.key + '.' + id;
  const index = await indexFor(key);
  if (index) {
    const pages = await Promise.all(Array.from({ length: index.count }, (_, i) => read(key + '.' + index.slot + '.' + i)));
    if (pages.some(p => !p)) throw new Error('Saved answers are unavailable on this device.');
    const record = JSON.parse(pages.join(''));
    if (record?.owner !== scope.owner) throw new Error('This exam belongs to another account.');
    return asDraft(record.draft, id);
  }
  // Never use a pre-upgrade, unscoped draft for automatic sync. Only a
  // successful /start for this precise attempt may import its edits.
  if (!serverConfirmed && scope.portal !== 'https://portal.cognitara.net') return null;
  const legacy = await AsyncStorage.getItem(scope.legacy + ':' + id) ??
    (serverConfirmed ? await AsyncStorage.getItem(LEGACY_KEY) : null);
  if (!legacy) return null;
  const old = JSON.parse(legacy);
  if (old?.attemptId !== id) return null;
  return asDraft({
    attemptId: id, examId: old.exam?.id, pendingAnswers: old.pendingAnswers ?? {},
    flagged: old.flagged ?? [], cursorId: old.questions?.[old.currentIndex]?.id,
    warningsCount: old.warningsCount ?? 0, idempotencyKey: old.idempotencyKey,
  }, id);
}

async function removeLegacy(scope: Scope, id: string) {
  await AsyncStorage.removeItem(scope.legacy + ':' + id);
  if (await AsyncStorage.getItem(scope.legacy) === id) await AsyncStorage.removeItem(scope.legacy);
  const old = await AsyncStorage.getItem(LEGACY_KEY);
  if (old && JSON.parse(old)?.attemptId === id) await AsyncStorage.removeItem(LEGACY_KEY);
}

// Caller serializes writes. Commit the index only after all pages arrive:
// interruptions never replace the last good journal with a partial answer set.
export async function storeDraft(scope: Scope, draft: ExamDraft) {
  if (!validId(draft.attemptId)) throw new Error('Invalid exam session.');
  const key = scope.key + '.' + draft.attemptId;
  const previous = await indexFor(key);
  const slot = previous?.slot === 1 ? 0 : 1;
  const value = JSON.stringify({ owner: scope.owner, draft }).replace(/[^\x20-\x7e]/g,
    ch => '\\u' + ch.charCodeAt(0).toString(16).padStart(4, '0'));
  const count = Math.ceil(value.length / pageSize);
  if (count > maxPages) throw new Error('Too many unsent answers for secure device storage.');
  for (let i = 0; i < count; i++) {
    await write(key + '.' + slot + '.' + i, value.slice(i * pageSize, (i + 1) * pageSize));
  }
  await metadata.setItem(key, JSON.stringify({ slot, count }));
  if (await metadata.getItem(scope.key) !== draft.attemptId) {
    await metadata.setItem(scope.key, draft.attemptId);
  }
  if (!previous) await removeLegacy(scope, draft.attemptId).catch(() => {});
  if (previous) await removePages(key, previous);
}

export async function removeDraft(scope: Scope, id: string) {
  if (!validId(id)) return;
  const key = scope.key + '.' + id;
  const index = await indexFor(key);
  await metadata.removeItem(key);
  if (index) await removePages(key, index);
  if (await metadata.getItem(scope.key) === id) await metadata.removeItem(scope.key);
  await removeLegacy(scope, id);
}
