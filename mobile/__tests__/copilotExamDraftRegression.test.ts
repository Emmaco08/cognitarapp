import { fetchCopilotThreadDetail, normalizeAgentTurnPayload, executeCopilotAction } from '../src/api/copilot';
import { apiRequest } from '../src/api/client';
import { metadataOnly, reviewPage, safeChart } from '../src/api/copilotDraftReview';
import { patchKey } from '../src/api/copilotReview';
import { preNormalizeMathInput, parseLatexToAst } from '../src/components/exam/InlineMathText';
jest.mock('../src/api/client', () => ({...jest.requireActual('../src/api/client'), apiRequest:jest.fn()}));
const post = apiRequest as jest.Mock;
const prompt = 'Change the duration of that exam to 20 mins and create 20 tough questions on that topic and add it to it';
const topicOnly = 'Change the duration of this exam to 20 minutes and change its topic to algebra';
const q=(i:number)=>({op:'add',question:{question:`Item ${i+1}. Evaluate $\\int_0^1 x^{${i+1}}\\,dx$.`,option1:`$\\frac{1}{${i+2}}$`,option2:'$x^2$',option3:'$\\sqrt{3}$',option4:'0',answer:'A',section:'Section A',explanation:'Integrate.',mandatory:true,bloom_level:'apply'}});
const action={action_type:'update_exam_settings',title:'Update exam duration',params:{exam_id:81,duration:20,exam_name:'Fixture calculus'},reversible:true};
const turn={id:'turn-b',prompt,reply_markdown:'Review both changes.',actions:[action],patch:{target_mode:'live',target_exam_id:81,ops:Array.from({length:20},(_,i)=>q(i))},visual_blocks:[{type:'bar_chart',title:'Bloom balance',unit:'Qs',rows:[{max:2,label:'Apply',value:2}]}]};
beforeEach(()=>post.mockReset());
it('preserves both independent reviews and all twenty questions, with no writes during send/reopen',async()=>{
  const live=normalizeAgentTurnPayload({...turn,ok:true},'thread1');
  expect(live.proposal?.payload).toEqual(action.params);
  expect(live.proposal?.state).toBe('pending');
  expect(live.question_patch?.target_exam_id).toBe(81);
  expect(live.question_patch?.ops).toHaveLength(20);
  expect(live.question_patch?.state).toBe('pending');
  expect(live.visual_blocks?.[0].rows).toEqual(turn.visual_blocks[0].rows);
  post.mockResolvedValue({ok:true,thread:{id:'thread1'},messages:[turn]});
  for(let i=0;i<2;i++){
    const saved=await fetchCopilotThreadDetail('thread1','teacher');
    const reply=saved.messages[1];expect(reply.question_patch).toEqual(live.question_patch);expect(reply.proposal).toEqual(live.proposal);
    expect(reply.visual_blocks).toEqual(live.visual_blocks);
  }
  expect(post.mock.calls.every(([,opt])=>opt.method==='GET')).toBe(true);
});
it.each([['change duration and add questions',false],[prompt,false],[topicOnly,true],['Change topic without adding questions',true],['Change the topic and generate 15 new MCQs',false]])('distinguishes settings from an explicit batch: %s',(str,only)=>expect(metadataOnly(String(str))).toBe(only));
it('suppresses unsolicited pending inserts live, on restored row records, and on restored split messages',async()=>{
  expect(normalizeAgentTurnPayload({...turn,ok:true,prompt:topicOnly}).question_patch).toBeNull();
  for(const rows of [[{...turn,prompt:topicOnly}],[{role:'user',content:topicOnly},{...turn,prompt:undefined,role:'assistant',content:'Add 20 questions.'}]]){
    post.mockResolvedValue({ok:true,thread:{id:'thread1'},messages:rows});
    const result=(await fetchCopilotThreadDetail('thread1','teacher')).messages[1];
    expect(result.question_patch).toBeNull();expect(result.content).toMatch(/do you mean the paper title/i);
  }
});
it('uses original question indexes across bounded pages including page 5',()=>{
  const ops=Array.from({length:20},(_,i)=>q(i));const all:string[]=[];
  for(let p=0;p<5;p++){const page=reviewPage(ops,p);expect(page.items).toHaveLength(4);expect(page.start).toBe(p*4);all.push(...page.items.map(x=>x.question.question));}
  expect(all).toEqual(ops.map(x=>x.question.question));expect(reviewPage(ops,20).current).toBe(4);
});
it('keeps finite native bar geometry and prevents invalid Unicode values from throwing during math rendering',()=>{
  expect(safeChart({rows:[null,{label:'bad',value:'NaN'}]})).toBeNull();
  expect(safeChart({rows:[{label:'ok',value:'2',max:NaN}]} )?.rows).toEqual([{label:'ok',value:2}]);
  expect(preNormalizeMathInput('&#x1F600; &#x110000; &#1114112;')).toContain('😀 &#x110000; &#1114112;');
  expect(parseLatexToAst('\\frac{x^{2}}{\\sqrt{x+1}}').kind).toBe('frac');
});
it('uses distinct, repeatable keys for separate confirmed updates to one draft',async()=>{
  const durationKey='mobile:action:0:run:turn-b', questionsKey=patchKey('thread1','turn-b',false);
  post.mockResolvedValue({ok:true,receipt:{operation_id:'op1',status:'succeeded',public_summary:'Saved'}});
  for (const n of [0,1]) {
    await executeCopilotAction({confirmed:true,action_type:'update_exam_settings',action_payload:action.params,message_id:turn.id,card_kind:'action',idempotency_key:durationKey},'teacher');
    await executeCopilotAction({confirmed:true,action_type:'insert_questions_to_exam',action_payload:{exam_id:81,questions:turn.patch.ops.map(o=>o.question)},message_id:turn.id,card_kind:'patch',idempotency_key:questionsKey},'teacher');
  }
  const payloads=post.mock.calls.filter(([url])=>String(url).endsWith('copilot-execute')).map(([,opt])=>opt.body);
  expect(payloads.map(p=>p.idempotency_key)).toEqual([durationKey,questionsKey,durationKey,questionsKey]);
  expect(durationKey).not.toBe(questionsKey);
});
