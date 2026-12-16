// Read a trusted implementation checkout. Only pure server functions are tested.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict')
if(!process.argv[2])throw Error('Pass the implementation repository root')
const root=path.resolve(process.argv[2])
const ts=require(path.join(root,'mobile/node_modules/typescript'))
const cache=new Map()
const modules=['copilot-schemas','copilot-memory','copilot-uploads','document-extract','copilot-welcome','copilot-agent-prompt','ai-question-parser']
function load(name){
 if(cache.has(name))return cache.get(name)
 if(!modules.includes(name))throw Error('Unexpected dependency '+name)
 const code=fs.readFileSync(path.join(root,'web/lib',name+'.ts'),'utf8')
 const js=ts.transpileModule(code,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText
 const exports={};cache.set(name,exports)
 const restricted=id=>{
  if(['crypto','node:crypto','node:zlib'].includes(id))return require(id)
  if(['./db','./portal-schema','./copilot-tools'].includes(id))return new Proxy({},{get(){throw Error('Service access is out of scope')}})
  return load(id.replace(/^\.\//,''))
 }
 new Function('exports','require','fetch',js)(exports,restricted,()=>{throw Error('No network in these checks')})
 return exports
}
let passed=0,failed=0
function check(name,fn){
 try{assert.ok(fn());passed++;console.log('PASS',name)}
 catch(e){failed++;console.log('FAIL',name,e.message)}
}
const s=load('copilot-schemas'),m=load('copilot-memory'),u=load('copilot-uploads'),w=load('copilot-welcome')
const role='teacher',closingQuestion='Would you like a marking guide?',pageContext={surface:'mobile'}
const follow=opts=>s.normalizeFollowupsV2({role,pageContext,followupMode:'cards',...opts})
const prohibited=(str,opts={})=>!follow({rawFollowups:[str,'Compare recent scores','Show trends'],...opts}).followups.some(x=>x.prompt===str||x.label===str)
check('closing question and specific affirmative prompt',()=>{const a=follow({followupMode:'yes_no',closingQuestion});return a.followup_mode==='yes_no'&&a.closing_question===closingQuestion&&/guide/i.test(a.followups[0].prompt)})
check('avoid duplicate closing question',()=>s.dedupeClosingQuestion('Here is a summary.\n\n'+closingQuestion,closingQuestion)==='Here is a summary.')
check('suppress choices during form',()=>follow({hasPendingCards:true}).followup_mode==='none')
check('suppress choices during write proposal',()=>follow({stagedActions:[{action_type:'create_student'}]}).followups.length===0)
check('respect no follow-ups mode',()=>follow({followupMode:'none'}).followups.length===0)
check('at most two distinct suggestions',()=>{const a=follow({rawFollowups:['Compare scores','Compare scores','Review my paper','Give examples']});return new Set(a.followups.map(f=>f.label)).size===2&&a.followups.length===2})
check('suppress web navigation on mobile',()=>prohibited('Open the results page'))
check('respect recent prompts',()=>prohibited('Compare test results',{recentPrompts:['Compare test results']}))
check('honour an active formatting preference',()=>prohibited('Add explanations',{permanentMemories:[{content:'Avoid explanations',active:true}]}))
check('suppress admin-only suggestions for teacher',()=>prohibited('Review pending student approvals'))
check('suppress regular exam creation for admin',()=>prohibited('Create a Biology exam',{role:'admin'}))
check('allow Common Entrance for admin',()=>!s.isAdminForbiddenSuggestion('Create a Common Entrance exam'))
check('reject private contact memory',()=>!m.scrubMemoryContent('Email me at teacher@example.com').cleaned)
check('preserve a harmless display preference',()=>m.scrubMemoryContent('Keep answers short').cleaned==='Keep answers short')
check('reject unknown state and invalid IDs',()=>{const q=m.sanitizeWorkingState({active_exam_id:-2,active_class:'SS 3',unexpected:'text'});return !q.active_exam_id&&!q.unexpected&&q.active_class==='SS 3'})
check('protect school name in greeting',()=>w.formatGreetingDisplayName('Cedar Heights College','admin','Cedar Heights College')==='Admin')
for(const role of ['admin','teacher'])check(role+' welcome includes distinct suggested actions',()=>{
 const a=w.buildDeterministicWelcome({role,time_bucket:'morning',surface:'mobile',display_name:'Alex',recent_in_app_actions:[],recent_exams:[],recent_thread_titles:[],empty_exams:[],unreleased_exams:[],recent_topics:[],subjects:['Biology'],total_exams:1,active_exams:1,live_attempts_count:1,pending_approvals_count:1})
 return a.starters.length===4&&new Set(a.starters.map(t=>t.label)).size===4
})
check('reject six attachments',()=>!u.validateOnlineAttachments(Array(6).fill({})).ok)
check('no implicit OCR without a file',()=>!u.isQuestionImportIntent('Extract questions',[]))
check('identify worksheet import',()=>u.isQuestionImportIntent('Extract questions from my worksheet',[{kind:'pdf',local_questions:[]}]))
check('deduplicate identical extracted items',()=>u.deduplicateExtractedQuestions([{question:'What is photosynthesis?'},{question:'What is photosynthesis?'}]).length===1)
console.log({passed,failed})
if(failed)process.exitCode=1
