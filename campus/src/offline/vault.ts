import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { checkQuestions, MAX_DRAFTS, paperDetails, PaperDraft } from './draft';

// The web preview deliberately keeps drafts in RAM. Never store answer keys in
// localStorage or AsyncStorage. Native storage uses unlocked, device-only keys.
const web = new Map<string, string>();
const native = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const read = async (key: string) => Platform.OS === 'web' ? web.get(key) ?? null : SecureStore.getItemAsync(key, native);
const write = async (key: string, value: string) => {
  if (Platform.OS === 'web') web.set(key, value);
  else await SecureStore.setItemAsync(key, value, native);
};
const remove = async (key: string) => {
  if (Platform.OS === 'web') web.delete(key);
  else await SecureStore.deleteItemAsync(key, native);
};

export type Shelf = { owner: string; revision: number; papers: PaperDraft[] };
type Head = { revision: number; slots: string };

// This is only an index, not an authentication check. We always compare the
// full origin, school, staff ID, role and username inside the secure value.
function indexFor(owner: string) {
  let id = 0;
  for (let i = 0; i < owner.length; i++) id = Math.imul(id, 31) + owner.charCodeAt(i) | 0;
  return 'ct.offline.1.' + (id >>> 0).toString(36);
}

function pages(value: string) {
  const result: string[] = [];
  let current = '', used = 0;
  for (const c of value) {
    const n = c.codePointAt(0)!;
    const bytes = n < 128 ? 1 : n < 2048 ? 2 : n < 65536 ? 3 : 4;
    if (used + bytes > 1700) { result.push(current); current = ''; used = 0; }
    current += c;
    used += bytes;
  }
  if (current) result.push(current);
  if (result.length > 128) throw new Error('Offline drafts are full. Remove a finished draft or shorten this one.');
  return result;
}

function validate(shelf: Shelf) {
  if (!Array.isArray(shelf.papers) || shelf.papers.length > MAX_DRAFTS)
    throw new Error('Keep up to 10 drafts on this device.');
  for (const p of shelf.papers) {
    paperDetails(p.title, p.className, p.subject, String(p.minutes));
    if (!p.id || !Array.isArray(p.questions)) throw new Error('This draft could not be opened.');
    if (p.questions.length) checkQuestions(p.questions);
  }
}

let queue = Promise.resolve();
function serial<T>(run: () => Promise<T>): Promise<T> {
  const next = queue.then(run);
  queue = next.then(() => {}, () => {});
  return next;
}

async function load(owner: string) {
  if (!owner) throw new Error('Sign in again to open local drafts.');
  const prefix = indexFor(owner);
  const raw = await read(prefix);
  const head: Head = raw ? JSON.parse(raw) : { revision: 0, slots: '' };
  if (!Number.isSafeInteger(head.revision) || !/^[01]{0,128}$/.test(head.slots) ||
      (raw !== null && !head.slots)) throw new Error('Could not read the draft index.');
  const chunks = await Promise.all(head.slots.split('').map(async (slot, i) => {
    const data = await read(prefix + '.' + i + '.' + slot);
    if (data === null) throw new Error('Could not read all saved questions. Reopen your drafts.');
    return data;
  }));
  const shelf: Shelf = chunks.length ? JSON.parse(chunks.join('')) : { owner, revision: 0, papers: [] };
  if (shelf.owner !== owner || shelf.revision !== head.revision) throw new Error('Unable to verify this draft library.');
  validate(shelf);
  return { prefix, head, chunks, shelf };
}

export function readShelf(owner: string) {
  return serial(async () => (await load(owner)).shelf);
}

// Copy-on-write pages. A failed write or power loss before the final head
// update leaves every prior page readable. Append/edit rewrites only changed
// chunks. An older mounted screen cannot overwrite a newer revision.
export function saveShelf(before: Shelf, papers: PaperDraft[]): Promise<Shelf> {
  return serial(async () => {
    const { prefix, head, chunks } = await load(before.owner);
    if (head.revision !== before.revision) throw new Error('Drafts changed. Reopen them before saving.');
    const next: Shelf = { owner: before.owner, revision: before.revision + 1, papers };
    validate(next);
    const data = pages(JSON.stringify(next));
    let slots = '';
    const key = (i: number, slot: string) => prefix + '.' + i + '.' + slot;
    for (const [i, page] of data.entries()) {
      const old = head.slots[i];
      if (page === chunks[i]) { slots += old; continue; }
      const slot = old === '1' ? '0' : '1';
      await write(key(i, slot), page);
      slots += slot;
    }
    await write(prefix, JSON.stringify({ revision: next.revision, slots }));
    for (let i = 0; i < head.slots.length; i++) {
      if (slots[i] !== head.slots[i]) await remove(key(i, head.slots[i])).catch(() => {});
    }
    return next;
  });
}
