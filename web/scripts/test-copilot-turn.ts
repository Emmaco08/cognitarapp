import assert from "node:assert/strict";
import { runPortalAgentCopilot } from "../lib/ai-agent-copilot";
import { buildPostConfirmFollowups } from "../lib/copilot-tools-v2";
import { normalizeFollowupsV2 } from "../lib/copilot-schemas";
import { separateFollowup, questionRequest } from "../lib/copilot-turn";
import { extractQuestionsJsonFromAiText } from "../lib/ai-question-parser";

const actor = {schoolId:"00000000-0000-4000-8000-000000000001",role:"teacher" as const,localId:1,username:"ada",displayName:"Ada"};
const pageContext={surface:"mobile"};
const state={active_exam_id:7,active_exam_name:"Philosophy",active_section_id:70};
const profile={accessible_exams:[{id:7,name:"Philosophy",sections:[{id:70,name:"Ethics"}]},{id:21,name:"History",sections:[]}]};
const question=(i:number)=>({question:"Identify concept "+i+"?",section:"Section A",option1:"one",option2:"two",option3:"three",option4:"four",answer:"B" as const,answer_detected:true,explanation:"",mandatory:false});
async function turn(message:string, repeat=false){
  const calls:number[]=[];
  let plans=0;
  let reply:any;
  for await (const ev of runPortalAgentCopilot({
    actor, pageContext,message,pool:[],history:[{role:"user",content:"Create a Philosophy exam"},{role:"assistant",content:"Created Philosophy"}],
    workingState:state,
    testOverrides:{
      buildActorProfile:async()=>profile as any,
      runStep:async()=>{plans++;throw Error("Unexpected planning call");},
      generateQuestions:async req=>{
        calls.push(req.count!);
        const questions=calls.length===1 ? [...Array.from({length:19},(_,i)=>question(i)),question(1)] : [question(repeat?1:19)];
        return {ok:true,questions,errors:[]};
      }
    }
  })) if(ev.event==="done") reply=ev.payload;
  assert.equal(plans,0);
  return {calls,reply};
}
async function run(){
  for (const msg of ["Add 20 questions to the exam I just created","Generate twenty questions","Generate 20 multiple-choice questions for Philosophy"]) {
    const {calls,reply}=await turn(msg);
    assert.deepEqual(calls,[20,1]);
    assert.equal(reply.question_patch.target_exam_id,7);
    assert.equal(reply.question_patch.target_section_id,70);
    assert.equal(new Set(reply.question_patch.ops.map((op:any)=>op.question.question)).size,20);
    assert.deepEqual(reply.proposed_actions,[]);
  }
  const short=await turn("Generate 20 questions",true);
  assert.equal(short.reply.question_patch,null);
  assert.match(short.reply.reply_markdown,/19 of 20/);
  assert.equal(short.reply.followup_mode,"yes_no");
  const hi=await turn("hi");
  assert.deepEqual(hi.calls,[]);
  assert.deepEqual(hi.reply.proposed_actions,[]);
  assert.equal(hi.reply.question_patch,null);
  assert.equal(questionRequest("Do not generate 20 questions").generation,false);
  assert.equal(extractQuestionsJsonFromAiText(JSON.stringify([{...question(1),answer:""}]))[0].answer_detected,false);
  assert.equal(separateFollowup("Ready. **Follow-up:** Would you like a breakdown?").question,"Would you like a breakdown?");
  const context={pageContext,role:actor.role,replyMarkdown:"Nine students at risk",followupMode:"cards"};
  assert.equal(normalizeFollowupsV2(context).followups.length,2);
  assert.equal(normalizeFollowupsV2({...context,hasPendingCards:true}).followups.length,0);
  assert.equal(buildPostConfirmFollowups("toggle_exam_active",{exam_name:"Philosophy",active:true}).length,1);
  console.log("PASS exam continuity, question counts, recovery, greetings, answer validation and follow-ups");
}
run().catch(e=>{console.error(e);process.exitCode=1;});
