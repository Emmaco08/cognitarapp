import assert from "node:assert/strict";
import { runPortalAgentCopilot } from "../lib/ai-agent-copilot";
import { questionBatches, validateBatches } from "../lib/copilot-turn";
import { mobileContinuation } from "../lib/copilot-continuation";
import { generateWelcomeFromSnapshot } from "../lib/copilot-welcome";
const actor = {schoolId:"00000000-0000-4000-8000-000000000001",role:"teacher" as const,localId:1,username:"test",displayName:"Test"};
const pool=[{id:"groq" as const,label:"test",apiKey:"fixture",textModel:"fixture",visionModel:"fixture"}];
const groups=[{section:"Mechanics",count:5,topic:"Forces"},{section:"Calculus",count:20,topic:"Kinematics"}];
const message="Add 5 questions on forces in the current section and create section Calculus with 20 physics math questions in it";
let mock:unknown={groups};
const original=global.fetch;
async function turn(message:string) {
  let reply:any;
  for await (const event of runPortalAgentCopilot({
    actor,pool,message,pageContext:{surface:"mobile"},history:[],workingState:{active_exam_id:7,active_section_id:70},
    testOverrides:{
      runReadTool:async()=>({live_attempts:3}),
      runStep:async req=>{
        if(!message.startsWith('Show live'))throw Error('Unplanned call');
        const meta={provider:'gemini' as const,provider_label:'',model:'fixture'};
        if(!req.toolObservations.length)return {...meta,step:{type:'tool_calls' as const,calls:[
          {tool:'get_live_attempts',args:{}},
          {tool:'generate_exam_questions',args:{topic:'Mechanics',count:3,exam_id:7}},
        ]}};
        assert.equal(req.toolObservations[0].tool,'get_live_attempts');
        return {...meta,step:{type:'final' as const,reply_markdown:'There are three live attempts.',proposed_actions:[],followups:[]}};
      },
      buildActorProfile:async()=>({accessible_exams:[{id:7,name:"Physics",sections:[{id:70,name:"Mechanics"}]}]}) as any,
      validateStagedAction:async(_a,action,params)=>{
        assert.equal(action,'delete_exam_questions');assert.equal(params.exam_id,7);
        assert.equal(params.all_questions,true);
        return {params:{exam_id:7,question_ids:[31,32]},details:["2 questions"]};
      },
      generateQuestions:async q=>({ok:true,errors:[],questions:Array.from({length:q.count!},(_,i)=>({
        question:q.topic+" "+i,section:"wrong",option1:"a",option2:"b",option3:"c",option4:"d",
        answer:"A" as const,answer_detected:true,explanation:"",mandatory:false
      }))})
    }
  }))if(event.event==="done")reply=event.payload;
  return reply;
}
async function test(){
  global.fetch=async()=>Response.json({choices:[{message:{content:JSON.stringify(mock)}}]});
  assert.deepEqual(questionBatches("Grade 12 maths questions"),[]);
  assert.deepEqual(questionBatches("Generate twenty-one calculus questions and four physics MCQs"),[21,4]);
  assert.deepEqual(questionBatches("Add twelve questions to section 2"),[12]);
  assert.deepEqual(questionBatches(message),[5,20]);
  assert.equal(validateBatches(groups,[20,5],[],message),null);
  const result=await turn(message);
  const ops=result.question_patch?.ops;
  assert.equal(ops?.length,25,result.reply_markdown);
  for(const g of groups)assert.equal(ops.filter((o:any)=>o.question.section===g.section).length,g.count);
  assert.equal(result.question_patch.target_exam_id,7);
  assert.deepEqual(result.proposed_actions,[]);
  const mixed=await turn('Show live attempts and generate 3 questions on Mechanics for Physics');
  assert.equal(mixed.question_patch.ops.length,3);
  assert.match(mixed.reply_markdown,/three live attempts/);
  mock={groups:groups.slice(0,1)};
  assert.equal((await turn(message)).question_patch,null);
  const removal=await turn("Delete all questions in Physics exam");
  assert.equal(removal.proposed_actions?.length,1,removal.reply_markdown);
  assert.equal(removal.proposed_actions[0].cautionary,true);
  assert.deepEqual(removal.proposed_actions[0].params.question_ids,[31,32]);
  assert.equal((await turn("Delete all questions in Biology exam")).proposed_actions.length,0);
  mock={mode:'cards',items:[{label:'Review difficulty',prompt:'Compare difficulty across Mechanics and Calculus.'}]};
  const follow=await mobileContinuation(result,message,'teacher',pool,5000,[]);
  assert.equal(follow.followups?.[0].label,'Review difficulty');
  mock={mode:'yes_no',question:'Would you like a comparison?',items:[{label:'Yes',prompt:'Compare these results'}]};
  const yes=await mobileContinuation({ok:true},'Review results','teacher',pool,5000,[]);
  assert.equal(yes.followup_mode,'yes_no');
  mock={starters:[{label:'Compare physics results',prompt:'Compare physics results',icon:'chart'}]};
  const welcome=await generateWelcomeFromSnapshot({pool,actorKey:'fixture',snapshot:{
    surface:'mobile',role:'teacher',recent_thread_titles:['Physics results'],recent_exams:[],subjects:[],assigned_classes:[],
    empty_exams:[],active_exam_names:[],unreleased_exams:[],local_hour:10,display_name:'Ada',page_type:'dashboard'
  } as any});
  assert.equal(welcome.starters.length,1);
  console.log('PASS grouped generation, safety, scoped deletion staging, AI continuations and AI-only starters');
}
test().finally(()=>{global.fetch=original;}).catch(err=>{console.error(err);process.exitCode=1;});
