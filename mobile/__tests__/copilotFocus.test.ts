import {
  auditPaper, auditPrompt, completedHistory, focusChoices, focusContext, readPaperAudit, resolveFocus,
  type PaperFocus,
} from '../src/api/copilotContext';
import {
  buildCopilotPromptText, detectAccidentalCredentialClient, executeCopilotAction, fetchCopilotThreadDetail,
  fetchCopilotThreadsPage, sendCopilotMessage,
} from '../src/api/copilot';
import { setApiBaseUrlOverride, setStoredToken } from '../src/api/client';
import { useCopilotStore } from '../src/stores/copilotStore';
import type { CopilotActorProfile, CopilotMessage } from '../src/api/types';
import { workflowIdeas, nextSteps } from '../src/components/copilot/copilotWorkflows';

const school = {
  role: 'teacher', username: 'synthetic', available_classes: ['All'], assigned_classes: ['SS 2'], form_class: 'SS 2',
  accessible_exams: [{ id: 7, name: 'Term 1', class_name: 'SS 2', active: false, sections: [{ id: 8, name: 'Algebra' }] }],
  accessible_ce_exams: [{ id: 7, name: 'Entrance', target_class: 'JS 1', active: false, sections: [] }],
} as unknown as CopilotActorProfile;
const teacherPaper: PaperFocus = { kind: 'exam', examId: 7, name: 'Term 1', className: 'SS 2', section: { id: 8, name: 'Algebra' } };
const adminPaper: PaperFocus = { kind: 'ce_exam', examId: 7, name: 'Entrance', className: 'JS 1' };
const studentPrompt: CopilotMessage = { id: 'q', role: 'user', content: 'Review recent results' };
const answer: CopilotMessage = { id: 'a', role: 'assistant', content: 'Here is the comparison.' };

const originalFetch = global.fetch;
function stub(data: unknown) {
  const fetchMock = jest.fn().mockResolvedValue({ ok: true, status: 200, text: async () => JSON.stringify(data) });
  global.fetch = fetchMock;
  return fetchMock;
}

beforeEach(async () => {
  setApiBaseUrlOverride('http://127.0.0.1:3999');
  await setStoredToken('fixture-only');
});
afterEach(() => {
  global.fetch = originalFetch;
  useCopilotStore.getState().resetAccountSession();
});

describe('Scoped teacher and administrator focus', () => {
  test('refuses foreign role, stale section and coincident paper identifiers', () => {
    const choices = focusChoices(school, 'teacher');
    expect(choices.classes).toEqual(['SS 2']);
    expect(resolveFocus(teacherPaper, choices)).toEqual(teacherPaper);
    expect(resolveFocus({...teacherPaper, section: {id: 77, name: 'Moved'}}, choices)).toBeNull();
    expect(resolveFocus(adminPaper, choices)).toBeNull();
    expect(focusChoices(school, 'admin').papers).toHaveLength(0);
    expect(focusChoices({...school, role:'admin'}, 'admin').papers.map(p => p.name)).toEqual(['Entrance']);
    expect(() => focusContext(teacherPaper, 'admin')).toThrow();
  });

  test('keeps focus through thread ID assignment, not history, account or private mode transitions', async () => {
    const state = useCopilotStore.getState;
    await state().hydrateForAccount('S1','teacher','test');
    const epoch = state().chatEpoch;
    state().setFocus(teacherPaper);
    state().setSelectedToolId('compare');
    state().setQuotedText('quoted', '1');
    state().setActiveThread('new-id');
    expect(state().focus).toEqual(teacherPaper);
    expect(state().chatEpoch).toBe(epoch);
    state().setActiveThread('other', []);
    expect(state()).toMatchObject({focus:null, selectedToolId:null, quotedText:null});
    expect(state().chatEpoch).toBeGreaterThan(epoch);
    state().setFocus(teacherPaper);
    state().setIsBusy(true);
    state().setPrivateMode(true);
    expect(state()).toMatchObject({focus:null, activeThreadId:null, isBusy:false});
    state().setFocus(teacherPaper);
    state().startNewChat();
    expect(state().focus).toBeNull();
    state().setFocus(teacherPaper);
    await state().hydrateForAccount('S2','teacher','test');
    expect(state().focus).toBeNull();
  });

  test('only requests one bounded page of chats to obtain both history and actor profile', async () => {
    const mock = stub({ok:true, profile: school, items:[]});
    const page = await fetchCopilotThreadsPage({includeProfile:true, limit:8}, 'teacher');
    expect(mock).toHaveBeenCalledTimes(1);
    expect(mock.mock.calls[0][0]).toContain('limit=8');
    expect(mock.mock.calls[0][0]).toContain('include_profile=1');
    expect(page.profile?.username).toBe('synthetic');
    expect((await fetchCopilotThreadsPage({includeProfile:true}, 'admin')).profile).toBeNull();
  });

  test('sends selected paper, section and class in the established page context, never full profile', async () => {
    const mock = stub({ok:true,reply_markdown:'Verified.'});
    await sendCopilotMessage({message:'Check this', focus:teacherPaper, privacy:'private', thread_id:'old'}, 'teacher');
    const request = JSON.parse(mock.mock.calls[0][1].body);
    expect(request.page_context).toMatchObject({
      exam_id: 7, exam_name:'Term 1', exam_kind:'exam', section_id:8, section_name:'Algebra', class_name:'SS 2',
      privacy:'private', surface:'mobile',
    });
    expect(request).not.toHaveProperty('thread_id');
    expect(JSON.stringify(request)).not.toContain('synthetic');
  });

  test('rejects mixed thread replies, turn IDs and stale history loads', async () => {
    stub({ok:true,thread_id:'other',reply:'unexpected'});
    await expect(sendCopilotMessage({message:'Review', thread_id:'one'}, 'teacher')).rejects.toThrow(/different chat/);
    stub({ok:true,turn_id:'foreign'});
    await expect(sendCopilotMessage({message:'Review', client_turn_id:'expected'}, 'teacher')).rejects.toThrow(/different chat/);
    stub({ok:true,thread:{id:'wrong'},messages:[]});
    await expect(fetchCopilotThreadDetail('expected','admin')).rejects.toThrow(/verify/);
  });

  test('requires explicit approval and rejects admin regular exam plans', async () => {
    const mock = stub({ok:true});
    await expect(executeCopilotAction({ action_type:'update', action_payload:{}, confirmed: false as any },'teacher')).rejects.toThrow(/confirm/i);
    await expect(executeCopilotAction({ action_type:'execute_plan', action_payload:{steps:[{action_type:'create_exam'}]}, confirmed:true },'admin')).rejects.toThrow(/Common Entrance/);
    expect(mock).not.toHaveBeenCalled();
  });
});

describe('Conversational continuity', () => {
  test('excludes announcements, interrupted pairs, private turns and accidental secrets', () => {
    const history = completedHistory([studentPrompt, answer, studentPrompt, {...answer,stopped:true}, studentPrompt,
      {...answer,is_streaming:true}, studentPrompt, {...answer,error_code:'offline'},
      {...studentPrompt, privacy:'private'}, {...answer, privacy:'private'},
      {...studentPrompt, content:'pin=12345'},answer],false,detectAccidentalCredentialClient);
    expect(history).toEqual([{role:'user',content:studentPrompt.content}, {role:'assistant',content:answer.content}]);
  });
  test('bounds history and preserves unverified action status without exposing protected receipt data', () => {
    const reply: CopilotMessage = {...answer,receipt:{operation_id:'private-id',status:'pending_approval',public_summary:'pending',handover_id:'secret-code'}};
    const history = completedHistory(Array(40).fill([studentPrompt,reply]).flat(),false,detectAccidentalCredentialClient);
    expect(history).toHaveLength(20);
    expect(history[19].content).toContain('pending_approval');
    expect(JSON.stringify(history)).not.toMatch(/private-id|secret-code/);
  });
  test('never truncates a long question to fit a quote or a slash command', async () => {
    const msg = 'a'.repeat(1470) + ' final question';
    const text = buildCopilotPromptText(msg, 'brief', 'q'.repeat(200));
    expect(text.startsWith('/brief ' + msg)).toBe(true);
    expect(text.length).toBeLessThanOrEqual(1500);
    const mock = stub({ok:true});
    await expect(sendCopilotMessage({message:'m'.repeat(1500),tool_id:'compare'}, 'teacher')).rejects.toThrow(/Shorten/);
    await expect(sendCopilotMessage({message:'Hi',quoted_text:'password: abcde'}, 'teacher')).rejects.toThrow(/password/);
    expect(mock).not.toHaveBeenCalled();
  });
  test('suggests different next steps by staff role and never overrides pending or declined cards', () => {
    expect(nextSteps('admin',studentPrompt,answer)[0].label).toContain('principal');
    expect(nextSteps('teacher',studentPrompt,answer)[0].label).toContain('lesson');
    expect(nextSteps('teacher',studentPrompt,{...answer,choice_resolved:'no'})).toEqual([]);
    expect(nextSteps('teacher',studentPrompt,{...answer,followups:[{label:'Custom',prompt:'custom'}]})).toEqual([]);
    expect(workflowIdeas('admin',adminPaper,null).map(x=>x.key)).toContain('cutoff');
    expect(workflowIdeas('teacher',teacherPaper,null).map(x=>x.key)).not.toContain('cutoff');
  });
});

describe('Read-only on-device question checks', () => {
  const q = {question:'What is six times two?',option1:'12',option2:'18',answer:'A',section_local_id:8};
  test('flags incorrect destinations, missing keys, duplicate stems and repeated choices', () => {
    const data = {ok:true,exam:{local_id:7},questions:[q,{...q,answer:'',option2:'12'}, {...q,section_local_id:34}]};
    const report = auditPaper(data,teacherPaper);
    expect(report.total).toBe(2);
    expect(report.flagged).toBe(2);
    expect(report.checks.map(c=>c.items)).toEqual([[2],[2],[1,2]]);
    expect(auditPrompt(report)).not.toContain(q.question);
    expect(() => auditPaper({...data,exam:{local_id:42}},teacherPaper)).toThrow(/verify/);
    expect(() => auditPaper({...data,ok:false},teacherPaper)).toThrow(/verify/);
  });
  test('accepts legacy answer text but checks for missing options, invalid keys, and blank stems', () => {
    const data = {ok:true, selected_exam_id:7, questions:[{...q,answer:'12'},
      {...q,question:'',option2:'',option3:'22',answer:'E'}]};
    expect(auditPaper(data,adminPaper).checks.map(c=>c.items)).toEqual([[2],[2],[2]]);
  });
  test('fetches only from the correct paper namespace and does not issue AI calls or writes', async () => {
    const mock = stub({ok:true,exam:{local_id:7},selected_exam_id:7,questions:[q]});
    await readPaperAudit(teacherPaper,'teacher');
    await readPaperAudit(adminPaper,'admin');
    expect(mock.mock.calls.map(call=>call[1].method)).toEqual(['GET','GET']);
    expect(mock.mock.calls[0][0]).toContain('/exams/7/questions');
    expect(mock.mock.calls[1][0]).toContain('/common-entrance?exam_local_id=7');
    await expect(readPaperAudit(adminPaper,'teacher')).rejects.toThrow();
    expect(mock).toHaveBeenCalledTimes(2);
  });
});
