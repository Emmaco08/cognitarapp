const SecureStore = jest.requireActual<typeof import('expo-secure-store')>('expo-secure-store');
import type { PortalUser } from '../src/api/types';
import { getApiBaseUrl, setStoredToken } from '../src/api/client';
import { asDesktopPaper, checkQuestions, fullStem, ownerOf, PaperDraft, paperDetails, prepareQuestion, readDesktopPaper, scoreRun, Transfer } from '../src/offline/draft';
import { readShelf, saveShelf } from '../src/offline/vault';
import { destinations, inspectTarget, transferDraft } from '../src/offline/transfer';

const alice: PortalUser = { role: 'teacher', id: 7, username: 'Ada', full_name: 'Ada', school_code: 'CT-A', school_name: 'A' };
const key = (user: PortalUser) => ownerOf(user, user.school_code, getApiBaseUrl())!;
const row = prepareQuestion({
  question_text: '2 + 2?', option_a: '3', option_b: '4', correct_option: 'B', explanation: 'Two pairs.',
});
const draft: PaperDraft = { id: 'x', ...paperDetails('Quiz', 'SS 2', 'Maths', '30'), questions: [row] };

describe('teacher desktop exchange and local test run', () => {
  it('maps numeric Windows keys, including D and explanations, and scores unanswered items as missed', () => {
    const paper = { ...draft, questions: [row, { ...row, section_name: 'Bonus', question_text: '3 + 3?', option_c: '5', option_d: '6', correct_option: 'D' }] };
    const json = asDesktopPaper(paper);
    expect(json.sections.map(s => s.questions[0].answer)).toEqual([2, 4]);
    const result = readDesktopPaper(JSON.stringify(json), 'local');
    expect(result).toEqual({ ...paper, id: 'local' });
    expect(scoreRun(result.questions, { 1: 'D' })).toBe(1);
  });
  it('preserves a desktop reading passage when flattening standalone questions', () => {
    const file = asDesktopPaper(draft);
    const input = { ...file, sections: [{ name: 'English', groups: [{ content: 'Read this.', questions: file.sections[0].questions }] }] };
    expect(fullStem(readDesktopPaper(JSON.stringify(input), 'x').questions[0])).toBe('Read this.\n\n2 + 2?');
  });
  it('rejects bad keys, repeated stems, unsupported pictures, and invalid durations', () => {
    expect(() => prepareQuestion({ ...row, correct_option: 'C' })).toThrow();
    expect(() => checkQuestions([row, { ...row, question_text: '  2    + 2?' }])).toThrow(/repeats/);
    expect(() => paperDetails('Test', 'SS 1', 'English', '-3')).toThrow();
    const json = asDesktopPaper(draft);
    expect(() => readDesktopPaper(JSON.stringify(json).replace('"answer":2', '"answer":0'), 'y')).toThrow(/answer/);
    expect(() => readDesktopPaper(JSON.stringify(json).replace('"answer":2', '"img":"photo","answer":2'), 'y')).toThrow(/diagram/);
  });
});

describe('secure local storage', () => {
  it('isolates portal, school, user ID and role; rejects students/mismatched school bindings', async () => {
    const first = await readShelf(key(alice));
    await saveShelf(first, [draft]);
    for (const user of [{ ...alice, id: 8 }, { ...alice, school_code: 'CT-B' }, { ...alice, role: 'admin' as const }]) {
      expect((await readShelf(key(user))).papers).toEqual([]);
    }
    expect(ownerOf(alice, 'CT-B', 'https://school')).toBeNull();
    expect(ownerOf({ ...alice, role: 'student' }, alice.school_code, getApiBaseUrl())).toBeNull();
    expect(ownerOf(alice, alice.school_code, 'https://other')).not.toEqual(key(alice));
    expect((await readShelf(key(alice))).papers).toEqual([draft]);
    await expect(saveShelf(first, [])).rejects.toThrow(/changed/);
  });
  it('keeps the previous copy readable across interrupted multi-page saves', async () => {
    const owner = key({ ...alice, id: 300 });
    const first = await saveShelf(await readShelf(owner), [draft]);
    const paper = { ...draft, questions: [{ ...row, question_text: 'ß Ⅷ 🧮'.repeat(480) }] };
    const original = SecureStore.setItemAsync;
    const spy = jest.spyOn(SecureStore, 'setItemAsync').mockImplementationOnce(original).mockRejectedValueOnce(new Error('Storage error'));
    try { await expect(saveShelf(first, [paper])).rejects.toThrow('Storage error'); } finally { spy.mockRestore(); }
    expect(await readShelf(owner)).toEqual(first);
    const next = await saveShelf(first, [paper]);
    expect((await readShelf(owner)).papers).toEqual([paper]);
    await saveShelf(next, []);
    expect((await readShelf(owner)).papers).toEqual([]);
  });
});

describe('append-only portal handoff', () => {
  const source = { local_id: 45, name: 'Quiz', exam_class: 'SS 2', active: false, effective_permission: 'admin' };
  const selected = { id: 45, title: 'Quiz', className: 'SS 2' };
  const section = { id: 7, title: 'A' };
  const target = { ...selected, sections: [section], existing: [] };
  const originalFetch = global.fetch;
  let user = alice;
  let live = false, fallback = false, incomplete = false, duplicate = false;
  let writes: any[] = [];
  let receipts: Transfer[] = [];
  async function send() {
    return transferDraft({ role: user.role === 'admin' ? 'admin' : 'teacher', owner: key(user), currentOwner: () => key(user),
      paper: draft, target, section, record: async update => { receipts.push(update); } });
  }
  beforeEach(async () => {
    user = alice;
    live = fallback = incomplete = duplicate = false;
    writes = []; receipts = [];
    await setStoredToken('test');
    global.fetch = jest.fn(async (url, init) => {
      const path = String(url);
      const reply = (data: any) => ({ ok: true, status: 200, text: async () => JSON.stringify(data) } as Response);
      if (path.includes('/auth/me')) return reply({ authenticated: true, ok: true, user, school: user });
      if (init?.method === 'POST') {
        expect(receipts[0].phase).toBe('check');
        writes.push([path, JSON.parse(String(init.body))]);
        return reply({ ok: true, added: incomplete ? 0 : 1 });
      }
      const exam = { ...source, active: live };
      return reply({
        ok: true, exam, exams: [exam, { ...source, active: true }, { ...source, exam_body: 'jamb' }, { ...source, active: undefined }],
        selected_exam_id: fallback ? 2 : 45, attempts: [], sections: [{ local_id: 7, section_name: 'A', exam_local_id: 45 }],
        questions: duplicate ? [{ question: row.question_text }] : [],
      });
    }) as typeof fetch;
  });
  afterEach(async () => { global.fetch = originalFetch; await setStoredToken(null); });
  it('sends regular questions only to a freshly checked inactive paper', async () => {
    expect(await destinations('teacher')).toEqual([selected]);
    await send();
    expect(writes).toHaveLength(1);
    expect(writes[0][0]).toMatch(/exams\/45\/questions$/);
    expect(writes[0][1].questions[0]).toMatchObject({ question: row.question_text, answer: 'B', section_local_id: 7 });
    expect(receipts.map(r => r.phase)).toEqual(['check', 'confirmed']);
  });
  it('sends admin questions only to the selected Common Entrance paper', async () => {
    user = { ...alice, role: 'admin' };
    await send();
    expect(writes[0][0]).toMatch(/common-entrance$/);
    expect(writes[0][1]).toMatchObject({ action: 'add_questions', exam_local_id: 45, section_local_id: 7 });
    expect(receipts[1].phase).toBe('confirmed');
  });
  it('refuses live papers, a fallback CE target, changed sections and duplicates', async () => {
    live = true;
    await expect(send()).rejects.toThrow();
    live = false; fallback = true;
    await expect(inspectTarget('admin', selected)).rejects.toThrow();
    fallback = false; duplicate = true;
    await expect(send()).rejects.toThrow();
    duplicate = false;
    await expect(transferDraft({ role: 'teacher', owner: key(user), currentOwner: () => key(user),
      paper: draft, target, section: { id: 2, title: 'Deleted' }, record: jest.fn() })).rejects.toThrow(/section changed/);
    expect(writes).toHaveLength(0);
  });
  it('never replays unconfirmed requests and blocks an account switch before posting', async () => {
    incomplete = true;
    await expect(send()).rejects.toThrow(/not confirmed/);
    expect(receipts.map(r => r.phase)).toEqual(['check']);
    const owner = key(alice);
    await expect(transferDraft({ role: 'teacher', owner, currentOwner: () => owner,
      paper: { ...draft, transfer: receipts[0] }, target, section, record: jest.fn() })).rejects.toThrow();
    await expect(transferDraft({ role: 'teacher', owner, currentOwner: () => key(user),
      paper: draft, target, section, record: async () => { user = { ...alice, id: 99 }; } })).rejects.toThrow(/changed/);
    expect(writes).toHaveLength(1);
  });
});
