import { matchingChoice, canSuggest, isAtLatest, suggestedTurns } from '../src/components/copilot/copilotConversation';
import { imageMime, attachmentRequest, uploadStatus } from '../src/api/copilotAttachments';
import { completedHistory } from '../src/api/copilotContext';
import { detectAccidentalCredentialClient, normalizeAgentTurnPayload, uploadCopilotFile, fetchCopilotMemoriesV12, updateCopilotMemorySettings } from '../src/api/copilot';
import { setApiBaseUrlOverride, setStoredToken } from '../src/api/client';
import { isCopilotSendBlocked, useCopilotStore } from '../src/stores/copilotStore';
import type { CopilotMessage, CopilotUploadAttachment } from '../src/api/types';

const ask = (content:string, extra:Partial<CopilotMessage> = {}):CopilotMessage => ({id:'u',role:'user',content,...extra});
const reply = (content:string, extra:Partial<CopilotMessage> = {}):CopilotMessage => ({id:'a',role:'assistant',content,...extra});
const prompt = ask('Compare SS 1 algebra results');
const response = reply('The average is 63% for submitted attempts. The lowest score was in algebra.');
const photo:CopilotUploadAttachment = {local_id:'photo',kind:'image',name:'Diagram.jpg',progress:0,state:'preparing'};

describe('Conversation-aware suggestions', () => {
  test.each(['What about SS 2?', 'Actually SS 2, not SS 1', 'No, I meant SS 2'])('respects class corrections: %s', content => {
    const teacher = suggestedTurns('teacher',ask(content),response,[prompt,response]);
    const admin = suggestedTurns('admin',ask(content),response,[prompt,response]);
    expect(teacher[0].prompt).toMatch(/lesson on algebra for SS 2/);
    expect(admin[0].prompt).toMatch(/principal.*SS 2/);
    expect(JSON.stringify(teacher)).not.toContain('SS 1');
  });
  test('full prompt is visible, pertinent, unique and in scope, never the clipped label', () => {
    const next = 'Compare the algebra scores for SS 1 against the last two comparable assessments.';
    const result = suggestedTurns('teacher',prompt,{...response,followups:[
      {label:'3–6 words',prompt:'3 to 6 words'},
      {label:'Other',prompt:'What is the capital city of Canada?'},
      {label:'Other class',prompt:'Compare algebra scores for JS 3 with the previous paper.'},
      {label:'Serious',prompt:'Approve all pending registrations for SS 1 before the exam.'},
      {label:'Export',prompt:'Download SS 1 results to a spreadsheet for every class.'},
      {label:'Compare',prompt:next},{label:'Again',prompt:next},
    ]});
    expect(result[0]).toEqual({label:next,prompt:next});
    expect(result.filter(r=>r.prompt === next)).toHaveLength(1);
    expect(result).toHaveLength(2);
  });
  test.each(['yes','3-6 words','Explain this…','Show me the password','Open the Results page','Approve everyone','Show the Common Entrance cutoffs'])('declines inappropriate choice %s', text => {
    expect(canSuggest(text,'teacher')).toBe(false);
  });
  test.each([
    [ask('Thanks!'),reply('You are welcome.')],
    [ask('Hi'),reply('Hi there!')],
    [ask('What time is it?'),reply('It is four o’clock.')],
    [prompt,reply('Which class?')],
    [prompt,reply('I cannot access current results.')],
    [prompt,reply('No results for this class.')],
    [prompt,{...response,choice_resolved:'no' as const}],
    [prompt,{...response,privacy:'private' as const}],
    [prompt,{...response,error_code:'offline'}],
    [prompt,{...response,stopped:true}],
    [prompt,{...response,is_streaming:true}],
    [prompt,{...response,closing_question:'Want me to explain?'}],
    [prompt,{...response,receipt:{operation_id:'op',status:'succeeded' as const,public_summary:'Complete'}}],
  ])('does not fill empty space with unrelated or premature suggestions (%#)', (q,a) => {
    expect(suggestedTurns('teacher',q,a)).toEqual([]);
  });
  test('only offers affirmative choices related to both the visible question and the current topic', () => {
    const choice = {...response,followup_mode:'yes_no' as const,closing_question:'Would you like me to group the algebra scores by topic?',
      followups:[{label:'Yes',prompt:'Group the algebra scores by topic.'}]};
    expect(matchingChoice(prompt,choice,'teacher')).toBe(true);
    expect(matchingChoice(prompt,{...choice,followups:[{label:'Yes',prompt:'Compare the last two physics papers.'}]},'teacher')).toBe(false);
    expect(matchingChoice(prompt,{...choice,closing_question:'Use 3 to 6 words?'},'admin')).toBe(false);
  });
  test('suppresses a next request already used in this conversation', () => {
    const first = suggestedTurns('teacher',prompt,response);
    const next = suggestedTurns('teacher',prompt,response,[ask(first[0].prompt),response]);
    expect(next).not.toContainEqual(first[0]);
  });
  test('avoids carrying the last class into a new topic or private conversation', () => {
    const question = ask('Explain photosynthesis');
    const answer = reply('Photosynthesis is how plants use sunlight.');
    const list = suggestedTurns('teacher',question,answer,[prompt,response]);
    expect(list[0].prompt).toContain('photosynthesis');
    expect(JSON.stringify(list)).not.toMatch(/algebra|SS 1/);
    expect(suggestedTurns('admin',ask('What about that?',{privacy:'private'}),
      reply('It needs a review.',{privacy:'private'}),[prompt,response])).toEqual([]);
  });
  test('retains a quoted request, focus, correction and conclusion, but never a credential', () => {
    const messages = [
      ask('Summarise this',{quoted_text:'password: secret838'}),reply('not to be stored'),
      ask('Fix the second example',{focus_label:'JS 2',quoted_text:'4x = 12'}),
      reply('The working: ' + 'x'.repeat(4000) + ' Therefore x = 3.',{closing_question:'Want another example?'}),
      ask('I meant 4x = 16.'),reply('Then x = 4.'),
    ];
    const history = completedHistory(messages,false,detectAccidentalCredentialClient);
    expect(history).toHaveLength(4);
    expect(history[0].content).toMatch(/Focus: JS 2[\s\S]*4x = 12/);
    expect(history[1].content).toContain('Therefore x = 3.\nWant another example?');
    expect(history[3].content).toEqual('Then x = 4.');
    expect(JSON.stringify(history)).not.toMatch(/secret838|not to be stored/);
  });
  test('empty success is not presented as a completed operation', () => {
    expect(normalizeAgentTurnPayload({ok:true})).toMatchObject({ok:false,error_code:'empty_response'});
  });
  test('account, role, school and thread changes clear drafts, photos and previous turns',async () => {
    const state = useCopilotStore.getState;
    await state().hydrateForAccount('school1','teacher','teacher1');
    for (const [school,role,name] of [['school1','teacher','teacher2'],['school1','admin','teacher2'],['school2','admin','teacher2']] as const) {
      state().setDraftText('Old');state().appendMessage(prompt);state().addUploadAttachment(photo);
      await state().hydrateForAccount(school,role,name);
      expect(state()).toMatchObject({draftText:'',messages:[],attachments:[]});
    }
    state().addUploadAttachment(photo);
    state().setActiveThread('new',[]);
    expect(state().attachments).toEqual([]);
    state().resetAccountSession();
  });
});

describe('Read position', () => {
  test.each([
    [400,420,0,false,true], [500,500,0,false,true], [1200,520,680,false,true],
    [1200,520,700,false,true], [1200,520,110,true,false],
    [1200,1100,110,false,true], [1200,520,634,true,true], [1200,520,634,false,false],
  ] as const)('content %i viewport %i offset %i pinned %s', (content,height,offset,pinned,expected) => {
    expect(isAtLatest(content,height,offset,pinned)).toBe(expected);
  });
});

describe('Visual Q&A', () => {
  // Mirrors the portal import router: pure visual Q&A, empty non-scan uploads,
  // and explicit negative prompts stay on general vision; direct extract/import/
  // create/add/turn question/exam prompts pass through unmodified for review.
  const noImport = /\b(?:do\s+not|don['’]t|never|without|no\s+need\s+to)\s+(?:extract|import|add|create|make|draft|turn|convert|transform)\b/i;
  const extracts = (text:string) => !text || (
    !noImport.test(text) &&
    /\b(add|import|extract|load|insert|create|generate|convert|turn|put|save|push|parse|make|draft|transform)\b/i.test(text) &&
    /\b(question|questions|exam|quiz|test|bank|section|mcq|multiple[\s-]?choice|assessment|paper)\b/i.test(text)
  );
  test.each([
    ['',/Describe what you can see/],
    ["What's in this image?", /What's in this image/],
    ['Explain the diagram.', /Explain the diagram/],
    ['Do not extract questions, just describe the graph.',/describe the graph/],
    ['Please explain question 3.',/question 3/],
  ] as const)('sends %s to the general vision branch', (question, expected) => {
    const outgoing = attachmentRequest(question,true);
    expect(outgoing).toMatch(expected);
    expect(extracts(outgoing)).toBe(false);
  });
  test.each([
    'Extract these questions',
    'Import the existing exam questions',
    'Create an exam from this',
    'Add these questions to SS2 Biology',
    'Turn it into exam questions',
    'Make 6 quiz questions about the diagram',
  ])('preserves direct import/creation intent %s', q => {
    expect(attachmentRequest(q,true)).toBe(q);
    expect(extracts(attachmentRequest(q,true))).toBe(true);
    expect(extracts(attachmentRequest('',true,'scan'))).toBe(true);
  });
  test('shows distinct, non-synthetic progress and handles unknown content types', () => {
    expect(uploadStatus(photo)).toBe('Preparing file…');
    expect(uploadStatus({...photo,state:'uploading'})).toBe('Uploading…');
    expect(uploadStatus({...photo,state:'uploading',progress:48})).toContain('48%');
    expect(uploadStatus({...photo,state:'checking'})).toBe('Checking file…');
    expect(isCopilotSendBlocked('Read this',[photo])).toMatchObject({blocked:true});
    expect(imageMime('/9j/AAAA')).toBe('image/jpeg');
    expect(imageMime('iVBORw0KGgoAA')).toBe('image/png');
    expect(imageMime('unreadable')).toBeNull();
  });
});

describe('Synthetic durable image transfers', () => {
  const original = global.fetch;
  const base = {filename:'file.jpg', data_url:'data:image/jpeg;base64,/9j/AAAA'};
  const fake = (state: string, id = 'file-id') => ({ok:true, status:201, text:async () => JSON.stringify({ok:true,upload_id:id,state})});
  beforeEach(async () => {setApiBaseUrlOverride('http://127.0.0.1:3999');await setStoredToken('fixture');});
  afterEach(() => {global.fetch = original;});
  test('ready upload needs one request', async () => {
    const mock = jest.fn().mockResolvedValue(fake('ready'));global.fetch = mock;
    expect(await uploadCopilotFile(base,'admin')).toMatchObject({state:'ready'});
    expect(mock).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mock.mock.calls[0][1].body)).toMatchObject({auto_complete:true});
  });
  test('legacy checking gate verifies ID before use',async () => {
    const mock = jest.fn().mockResolvedValueOnce(fake('checking')).mockResolvedValueOnce(fake('ready','wrong-id'));
    global.fetch = mock;
    await expect(uploadCopilotFile(base,'teacher')).rejects.toThrow(/verification/);
    expect(mock).toHaveBeenCalledTimes(2);
  });
  test('failed upload can be retried',async () => {
    const mock = jest.fn().mockResolvedValueOnce(fake('failed')).mockResolvedValueOnce(fake('ready'));
    global.fetch = mock;
    await expect(uploadCopilotFile(base,'teacher')).rejects.toThrow(/verified/);
    expect(await uploadCopilotFile(base,'teacher')).toMatchObject({state:'ready'});
  });
  test('cancel prevents a transfer, including late completion',async () => {
    const ctrl = new AbortController();
    const mock = jest.fn().mockImplementation(async () => {ctrl.abort();return fake('ready');});
    global.fetch = mock;
    await expect(uploadCopilotFile({...base,signal:ctrl.signal},'teacher')).rejects.toThrow();
    await expect(uploadCopilotFile({...base,signal:ctrl.signal},'teacher')).rejects.toThrow(/cancelled/);
    expect(mock).toHaveBeenCalledTimes(1);
  });
});


describe('Account memory contract', () => {
  const prev = global.fetch;
  const flags = {allow_recent_context:false, memory_enabled:false, allow_recall:false, allow_learning:true};
  const stub = (data: unknown) => { global.fetch = jest.fn().mockResolvedValue({ok:true, status:200, text:async () => JSON.stringify(data)}); };
  beforeEach(async () => {setApiBaseUrlOverride('http://127.0.0.1:3999');await setStoredToken('fixture');});
  afterEach(() => {global.fetch = prev;});
  test.each([{ok:true,...flags},{ok:true,settings:flags}])('reads flat and wrapped memory flags without re-enabling recall: %#',async response => {
    stub(response);
    expect((await fetchCopilotMemoriesV12('admin')).settings).toEqual(flags);
    expect(await updateCopilotMemorySettings({allow_learning:true},'teacher')).toEqual(flags);
  });
  test('does not report unverified or mismatched preference changes as successful',async () => {
    stub({ok:false});
    await expect(updateCopilotMemorySettings({allow_learning:true},'admin')).rejects.toThrow();
    stub({ok:true,...flags});
    await expect(updateCopilotMemorySettings({allow_learning:false},'teacher')).rejects.toThrow();
  });
});
