import assert from 'node:assert/strict';
import { normalizeFollowupsV2 } from '../lib/copilot-schemas';
import { sanitizeCopilotMarkdown } from '../lib/copilot-agent-prompt';
import { stripSecretsFromPayload } from '../lib/copilot-v12';
import { recentTaskHints, detectLowRiskFormattingSignal } from '../lib/copilot-memory';
import { generateWelcomeFromSnapshot, type WelcomeSnapshot } from '../lib/copilot-welcome';

async function run() {
  const table = '| Class | Score |\n| --- | --- |\n| SS 1 | 76% |\n\n- Item one\n- Item two';
  assert.equal(stripSecretsFromPayload({reply_markdown:table}).reply_markdown, table);
  assert.equal(sanitizeCopilotMarkdown('No pending requests. (teacher_student_registration_mode: disabled) **Follow-ups:** none'), 'No pending requests.');
  assert.equal(detectLowRiskFormattingSignal("Don't use bullet points"), null);
  assert.equal(detectLowRiskFormattingSignal("Explain each answer")?.pattern_key, 'worked_solutions');
  assert.deepEqual(recentTaskHints([{active_exam_name:'History'}, {active_exam_name:'Math',active_student_name:'Example'}, {last_topic:'secret token'}, {active_exam_name:'Math'}], 'Math'), ['Math','History']);
  const opts = {role:'admin' as const, pageContext:{surface:'mobile'}};
  assert.equal(normalizeFollowupsV2({...opts,rawFollowups:[],replyMarkdown:'Hello!'}).followups.length,0);
  assert.equal(normalizeFollowupsV2({...opts,rawFollowups:['Compare scores']}).followups.length,1);
  const snapshot: WelcomeSnapshot = {
    role:'teacher', surface:'mobile',display_name:'Alex',local_hour:10,time_bucket:'morning',page_type:'dashboard',
    current_exam_name:'',subjects:['Biology'],assigned_classes:['SS 3'],total_exams:1,active_exams:1,active_exam_names:['Biology'],
    empty_exams:[],live_attempts_count:0,paused_attempts_count:0,unreleased_exams:[],pending_approvals_count:0,recent_thread_titles:['Biology']
  };
  const original=globalThis.fetch;
  let calls=0;
  try {
    globalThis.fetch=async (_url, init)=>{
      calls++;
      const text=JSON.stringify({starters:[{label:'Compare scores',prompt:'Compare class scores'},{label:'Add a teacher',prompt:'Add a teacher'}]});
      assert.match(String(init?.body), /Biology/);
      return Response.json({candidates:[{content:{parts:[{text}]}}]});
    };
    const request={actorKey:'flight-test',snapshot,pool:[{id:'gemini' as const,label:'mock',textModel:'mock',visionModel:'mock',apiKey:'unused'}]};
    const a=await generateWelcomeFromSnapshot(request);
    assert.equal(a.source,'ai');
    assert.equal(a.starters[0].label,'Compare scores');
    assert(!a.starters.some(x=>x.label==='Add a teacher'));
    assert((await generateWelcomeFromSnapshot(request)).cached);
    await generateWelcomeFromSnapshot({...request,snapshot:{...snapshot,recent_thread_titles:['Math']}});
    assert.equal(calls,2);
  } finally {globalThis.fetch=original;}
  console.log('Flight regression checks passed');
}
run().catch(e=>{console.error(e);process.exitCode=1;});
