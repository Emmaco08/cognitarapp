import { apiRequest, ApiError } from '../src/api/client';
import {
  executeCopilotAction, normalizeAgentTurnPayload, normalizeQuestionPatch,
  parseQuestionsWithAI, reconcileCopilotOperation,
} from '../src/api/copilot';
import { answerLetter, needsReview, patchKey, questionIssue } from '../src/api/copilotReview';
import { bulkImportQuestions } from '../src/api/exams';

jest.mock('../src/api/client', () => ({
  ...jest.requireActual('../src/api/client'), apiRequest: jest.fn(),
}));
const request = apiRequest as jest.Mock;
const q = { question: '3 + 7?', option1: '10', option2: '12', answer: 'A' };
const card = { ops: [{ op: 'add', question: q }], source_mode: 'generated' };
const trace = [{ tool: 'web_search' }, { tool: 'read_webpage' }];
const hit = { url: 'https://example.org/math', snippet: 'Three and seven make ten.' };
const draft = { ok: true, question_patch: card, tool_trace: trace };
const apply = {
  action_type: 'insert_questions_to_exam', action_payload: { exam_id: 110, questions: [q] },
  thread_id: 't1', message_id: 'm1', card_kind: 'patch' as const, confirmed: true as const,
};
const receipt = { operation_id: 'o1', status: 'succeeded', public_summary: 'Added one.' };
const added = { ok: true, inserted_count: 1, receipt };

beforeEach(() => { request.mockReset(); });

describe('Native staff review', () => {
  test('attempts, failed results, blank excerpts and non-web links cannot unlock a research patch', () => {
    for (const sources of [[], [{ ...hit, snippet: '  ' }], [{ ...hit, error: 'offline' }],
      [{ ...hit, url: 'tel:555' }], [{ ...hit, url: 'https://user@real.example' }]]) {
      const result = normalizeAgentTurnPayload({ ...draft, sources });
      expect(result.question_patch).toBeNull();
      expect(result.reply).toMatch(/source excerpts/);
    }
    expect(normalizeAgentTurnPayload({ ...draft, tool_trace: [{ tool: 'web_search', ok: false, sources: [hit] }] })
      .question_patch).toBeNull();
    expect(normalizeAgentTurnPayload({ ok: true, question_patch: card }, null, { webRequested: true })
      .question_patch).toBeNull();
  });

  test('only a successful draft with checkable excerpts can enter research review; A is not auto-confirmed', () => {
    const response = {
      ...draft, sources: [{ url: hit.url }],
      visual_blocks: [{ type: 'web_sources', items: [hit, hit] }],
      proposed_actions: [{ action_type: 'insert_questions_to_exam', params: apply.action_payload }],
      plan_card: { steps: [{ action_type: 'insert_ce_questions' }] },
    };
    const turn = normalizeAgentTurnPayload(response);
    expect(turn.sources).toEqual([expect.objectContaining({ url: hit.url, excerpt: hit.snippet })]);
    expect(turn.question_patch?.research).toBe(true);
    expect(needsReview(turn.question_patch!.ops[0])).toBe(true);
    expect(turn.proposed_actions).toBeUndefined();
    expect(turn.plan_card).toBeNull();
    expect(normalizeAgentTurnPayload({ ...response, ok: false }).question_patch).toBeNull();
    expect(normalizeAgentTurnPayload({ ...response, research_failed: true }).question_patch).toBeNull();
    expect(normalizeAgentTurnPayload({ ...response, question_patch: { ops: [] } }).question_patch).toBeNull();
  });

  test('ordinary drafts work without a search; persisted receipts never turn into a fresh insert', () => {
    expect(normalizeAgentTurnPayload({ ok: true, question_patch: card }).question_patch?.ops).toHaveLength(1);
    const archived = { ...card, state: 'pending', persisted_state: 'applied', result_meta: receipt };
    const turn = normalizeAgentTurnPayload({ prompt: '/web quiz', patch: archived }, 't1', { history: true });
    expect(turn.question_patch?.state).toBe('applied');
    expect(turn.question_patch?.receipt?.operation_id).toBe('o1');
    expect(normalizeAgentTurnPayload({ patch: card }).question_patch).toBeNull();
  });

  test('rejects blank stems, malformed or duplicate options, ambiguous keys, gaps and absent answer targets', () => {
    for (const value of [undefined, {}, ['A'], 'A or C', 'E', null, 0]) expect(answerLetter(value)).toBe('');
    expect(answerLetter(' b ')).toBe('B');
    expect(questionIssue(q)).toBeUndefined();
    for (const invalid of [{ question: ' ' }, { option2: '10 ' }, { option1: '' }, { option4: '5' },
      { answer: 'C' }, { answer: 'E' }, { option3: '   ', answer: 'C' }]) {
      expect(questionIssue({ ...q, ...invalid })).toBeTruthy();
    }
    const malformed = normalizeQuestionPatch({ ops: [{ question: { ...q, option1: {}, answer: ['A'] } }] });
    expect(malformed?.ops[0]).toMatchObject({ answer: '', option1: '', flagged: true });
  });

  test('refuses invalid rows, plans bypassing review and admin regular papers before dispatch', async () => {
    await expect(executeCopilotAction(apply, 'admin')).rejects.toThrow(/Common Entrance/);
    await expect(executeCopilotAction({ ...apply, card_kind: 'action' }, 'teacher')).rejects.toThrow(/Review/);
    await expect(executeCopilotAction({ ...apply, action_payload: { questions: [{ ...q, answer: 'D' }] } }, 'teacher'))
      .rejects.toThrow(/Review/);
    await expect(executeCopilotAction({ ...apply, action_type: 'execute_plan',
      action_payload: { steps: [{ action_type: 'insert_ce_questions' }] } }, 'teacher')).rejects.toThrow(/Review/);
    expect(request).not.toHaveBeenCalled();
  });

  test('double tap dispatches once; a re-opened card has the same server idempotency key', async () => {
    let release!: (value: unknown) => void;
    request.mockImplementationOnce(() => new Promise(resolve => { release = resolve; }));
    const first = executeCopilotAction(apply, 'teacher');
    await expect(executeCopilotAction(apply, 'teacher')).rejects.toThrow(/Already saving/);
    expect(request).toHaveBeenCalledTimes(1);
    release(added);
    expect((await first).ok).toBe(true);
    request.mockResolvedValueOnce(added);
    await executeCopilotAction(apply, 'teacher');
    const keys = request.mock.calls.map(([, opts]) => opts.body.idempotency_key);
    expect(keys[0]).toEqual(keys[1]);
    expect(keys[0]).not.toBe(patchKey('t1', 'm1', true));
  });

  test('a missing, partial or contradictory receipt is not success; CE works with a measured result', async () => {
    for (const value of [{ ok: true }, { ...added, inserted_count: 0 }, { ...added, ok: false },
      { ...added, receipt: { ...receipt, counts: { failed: 1 } } }]) {
      request.mockResolvedValueOnce(value);
      const result = await executeCopilotAction(apply, 'teacher');
      expect(result.ok).toBe(false);
      expect(result.receipt.status).not.toBe('succeeded');
    }
    request.mockResolvedValueOnce(added);
    expect((await executeCopilotAction({ ...apply, action_type: 'insert_ce_questions' }, 'admin')).ok).toBe(true);
  });

  test('lost receipt uses the exact POST operation ID in a GET; no duplicate POST and no stale status', async () => {
    request.mockRejectedValueOnce(new ApiError('offline', { isNetwork: true }));
    const result = await executeCopilotAction(apply, 'teacher');
    expect(result.status).toBe('unknown');
    const id = request.mock.calls[0][1].body.operation_id;
    expect(result.receipt.operation_id).toBe(id);
    request.mockResolvedValueOnce({ ...added, receipt: { ...receipt, operation_id: id } });
    expect(await reconcileCopilotOperation(id, 'teacher')).toMatchObject({
      found: true, response_body: { inserted_count: 1 }, receipt: { operation_id: id },
    });
    expect(request.mock.calls[1][0]).toBe('/api/v1/ai/copilot-operations/' + id);
    expect(request.mock.calls[1][1].method).toBe('GET');
    request.mockResolvedValueOnce(added);
    expect((await reconcileCopilotOperation(id, 'teacher')).found).toBe(false);
    expect(request.mock.calls.filter(([, opts]) => opts.method === 'POST')).toHaveLength(1);
  });

  test('a reviewed import uses the chosen paper and section and keeps the human-selected key', async () => {
    request.mockResolvedValueOnce({ ok: true, added: 1 });
    const result = await bulkImportQuestions(23, { questions: [{
      question_text: '2 + 2?', option_a: '5', option_b: '4', correct_option: 'B', section_id: 145,
    }] }, 'teacher');
    expect(result.imported_count).toBe(1);
    expect(request.mock.calls[0][0]).toBe('/api/v1/portal/exams/23/questions');
    expect(request.mock.calls[0][1].body.questions[0]).toMatchObject({ section_local_id: 145, answer: 'B' });
  });

  test('Smart import rejects an empty extraction and never guesses A or invents a saved count', async () => {
    request.mockResolvedValueOnce({ ok: true, questions: [] });
    await expect(parseQuestionsWithAI({ text: 'empty' }, 'teacher')).rejects.toThrow(/No usable/);
    request.mockResolvedValueOnce({ ok: true, questions: [{ ...q, answer: '' }, { ...q, answer: 'b' }] });
    const parsed = await parseQuestionsWithAI({ text: 'quiz' }, 'teacher');
    expect(parsed.questions.map(row => row.correct_option)).toEqual(['', 'B']);
    request.mockResolvedValueOnce({ ok: true });
    await expect(bulkImportQuestions(110, { questions: [parsed.questions[1]] }, 'teacher')).rejects.toThrow(/count/);
  });
});
