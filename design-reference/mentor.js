let planIndex=0,attachedItems=[],planSeed=null
function questionPool(subject){
 if(subject==='Mathematics')return maths
 if(subject==='Biology')return biology
 return practiceSet().filter(v=>v.section===subject.split(' ')[0])
}
function mentorSend(prompt,key=''){
 const a=acct(),chat=a.chat
 if(!prompt||!$('#thinking')||a.busy)return
 if(teacher()&&!key&&!attached&&/check|readiness|audit/i.test(prompt)){
 const match=thatPaper(prompt)
 if(match&&!/^how/i.test(prompt)){targetPaper=match;key='readiness'}
 }
 const seed=planSeed;planSeed=null
 if(!key&&!attached&&teacher()&&!targetPaper&&(/^(plan|make|create|set|build)( an?| me an?)? (exam|test|paper)[.!]?$/i.test(prompt)||/^(create |generate )?(a )?form b$/i.test(prompt))){a.unsent='';return newForm(/form b/i.test(prompt)?'forms':'blueprint')}
 const help=!key&&/^(how |where |can i )/i.test(prompt)
 const reply=getReply(prompt,key||(/(plan|make|build|set|create).*(exam|paper|test)/i.test(prompt)?'blueprint':''))
 const d=reply[4]
 if(help&&!attached)delete d.questions
 if(admin()&&d.questions){delete d.questions;reply[1]='You can create questions for Common Entrance. Teachers manage the content of regular and JAMB papers.';reply[2]='go:entrance';d.label='Open Common Entrance'}
 if(admin())schoolReply(reply,prompt)
 if(attached&&teacher()){reply[0]=attached+'\n'+prompt;d.questions=attachedItems.map(copyItem)}
 if(teacher()&&key==='revise'&&targetPaper){
 const t=targetPaper,items=t.qs.map(copyItem)
 const repeated=items.filter((v,i)=>items.findIndex(w=>w.t.trim().toLowerCase()===v.t.trim().toLowerCase())!==i)
 d.plan={modify:true,original:JSON.stringify(t),target:t,title:t.name,subject:t.subject,cls:t.cls,mins:t.mins,items,phase:'Review'}
 d.questions=items
 reply[1]=(repeated.length?'Repeated questions · '+repeated.map(v=>items.indexOf(v)+1).join(', '):'No repeated question text found.')+' Review the keys, edit choices, or remove questions from the draft.'
 reply[2]=''
 }else if(d.questions){
 const subject=seed?.subject||targetPaper?.subject||(/math|algebra|equation/i.test(prompt)?'Mathematics':'')||subjects.find(s=>prompt.toLowerCase().includes(s.toLowerCase().split(' ')[0]))||'Biology'
 const cls=seed?.cls||targetPaper?.cls||classes.find(c=>prompt.toUpperCase().includes(c))||classroom
 const pool=attached?attachedItems:seed?.parallel?listing(seed.parallel):questionPool(subject)
 const n=seed?.n||+(prompt.match(/(\d+)\s+(?:\w+\s+)?(?:questions?|items?|mcqs?)/i)?.[1]||pool.length)
 const vs=pool.slice(0,n).map(copyItem)
 if(reply[3]==='forms')vs.forEach(v=>{v.o.reverse();v.k=3-v.k})
 d.questions=vs
 d.plan={parallel:seed?.parallel,target:targetPaper,subject,title:targetPaper?.name||seed?.title||subject+' review',cls,mins:targetPaper?.mins||seed?.mins||20,items:vs,phase:'Review'}
 reply[1]=(n>vs.length?'I found '+vs.length+' matching questions. ':'')+(targetPaper?'Review the additions to your draft.':'Here’s a plan for your class. Check the questions before creating the draft.')
 }else if(reply[3]==='readiness'&&papers.length){
 const p=targetPaper||papers.find(p=>!p.live)||papers[0],vs=p.parts?assemble(p,true):p.qs
 const issues=vs.filter(v=>!v.o[v.k]||new Set(v.o).size<4)
 reply[1]=p.name+'\n'+(!vs.length?'Add at least one question in an active section.':issues.length?'Review the answer choices in '+quantity(issues.length,'question')+'.':'Each question has four distinct options and an answer key. Check that the diagrams match the questions.')
 reply[2]='paper:'+papers.indexOf(p);d.metrics=[[vs.length,'Questions'],[issues.length,'To review'],[vs.length?Math.floor(p.mins*60/vs.length)+'s':'–','Per item']];d.label='Open paper'
 }
 if(['brief','invigilate'].includes(reply[3]))d.metrics[1][0]=liveCount()
 if(teacher()&&reply[2]==='nav:people')reply[2]='nav:classes'
 withContext(reply,prompt,key,a)
 runReply(a,reply)
}
function revealTurn(i){
 const el=document.querySelectorAll('.turn')[i]
 if(!el)return
 el.scrollIntoView({block:'start',behavior:reduce.matches?'instant':'smooth'})
 motion(el,[{opacity:0,transform:'translateY(20px)'},{opacity:1,transform:'none'}],430)
}
const activePlan=()=>acct().chat[planIndex][4].plan
function configurePlan(){
 const p=activePlan()
 return sub('Review plan',title(txt(p.title),p.modify?'Review your current questions':p.target?'Add to existing draft':'Create a draft · Only you can start the exam')+
 (p.modify?'':p.target?select('Destination section','planPart',setupPaper(p.target).parts.map(s=>s.name)):field('Paper title','planName',p.title)+duo(select('Class','planClass',classes,p.cls),field('Minutes','planTime',p.mins,'','number')))+
 subtitle('Questions')+hintLine(p.modify?'Expand to edit. Unticked questions will be removed from your draft when you approve.':'Expand to check each answer. Untick any questions you want to leave out.')+planChoices(p),primary('approvePlan',p.modify?'Approve changes':p.target?'Approve additions':'Approve & create','check'))
}
function mentorAction(k,x,i){
 if(planEditCommand(k,i))return true
 const a=acct(),p=a.chat[i]?.[4]?.plan
 switch(k){
 case 'reviewPlan':planIndex=i;go('planEdit');break
 case 'cancelPlan':clearTimeout(p.timer);p.phase='Cancelled';repaint();break
 case 'confirmPlanEdit':close();activePlan().confirmed=true;mentorAction('approvePlan');activePlan().confirmed=false;break
 case 'approvePlan':{
 const plan=activePlan(),which=planIndex,chat=a.chat
 const items=plan.items.filter((_,j)=>saveField('use'+j)),name=plan.target?plan.title:val('planName'),mins=plan.target?plan.mins:+val('planTime')
 if(plan.modify&&items.length<plan.items.length&&!plan.confirmed){
 sheet('removals','Remove questions?',note(quantity(plan.items.length-items.length,'question')+' will be removed from this draft.')+primary('confirmPlanEdit','Apply changes','check')+gap+second('close','Keep reviewing'));break}
 if(!items.length||!name||!Number.isInteger(mins)||mins<1||mins>600){toast('Check paper details and select questions.');break}
 if(!plan.target)plan.cls=val('planClass')
 const section=val('planPart')||plan.subject+' Questions'
 Object.assign(plan,{title:name,mins,items,phase:'Working',step:0})
 back();revealTurn(which)
 const run=()=>{
 if(++plan.step===3){
 const paperRef=plan.target||setupPaper({...paper(name,[],mins,'doc',false),subject:plan.subject,cls:plan.cls,release:false})
 if(plan.target&&(!papers.includes(paperRef)||paperRef.live||(plan.modify?JSON.stringify(paperRef)!==plan.original:!paperRef.parts.some(s=>s.name===section))))plan.phase='Draft unavailable'
 else{
 if(!plan.target)papers.push(paperRef)
 if(plan.parallel&&!plan.parallel.parts){paperRef.parts=[...new Set(items.map(v=>v.section||section))].map(partDefaults)}
 if(plan.parallel?.parts){paperRef.parts=structuredClone(plan.parallel.parts);paperRef.bundles=structuredClone(plan.parallel.bundles)}
 plan.result=paperRef;plan.before=paperRef.qs.slice()
 if(plan.modify)paperRef.qs=items.map(copyItem)
 else paperRef.qs.push(...items.map(v=>({...copyItem(v),section:plan.parallel&&v.section?v.section:section})))
 plan.snapshot=JSON.stringify(paperRef);plan.phase='Complete';change('Copilot · '+name)
 }
 }else plan.timer=setTimeout(run,620)
 if(teacher()&&page==='copilot'&&a.chat===chat)updatePlanTurn(which,plan)
 }
 plan.timer=setTimeout(run,620);break}
 case 'openPlan':if(!papers.includes(p.result)){toast('This paper has been removed.');break}current=papers.indexOf(p.result);go('paper');break
 case 'undoPlan':if(!papers.includes(p.result)||p.result.live||JSON.stringify(p.result)!==p.snapshot){toast('The paper has changed. Undo is unavailable.');break}
 if(p.target)p.result.qs=p.before;else papers.splice(papers.indexOf(p.result),1)
 current=0;p.phase='Undone';change('Copilot change undone');repaint();break
 default:return false
 }
 return true
}
function planChoices(p){
 return p.items.map((v,j)=>`<div class="reviewItem">${check('Question '+(j+1),'use'+j,true)}<details><summary>${rich(v.t)}</summary>${inspect({...v,t:'Choices'})}${second('reviseItem:'+j,'Edit question','edit')}</details></div>`).join('')
}
function planEditCommand(k,i){
 const a=acct()
 if(k==='draftAssist'){
 const p=exam()
 sheet('assist','Copilot',hintLine(txt(p.name))+cell('draftMore','file-plus','Draft new questions','Review suggestions before adding')+(p.qs.length?cell('improvePlan','edit','Revise this paper','Edit questions, check keys or remove duplicates')+cell('paperCheck','check-circle','Check readiness','Inspect your question set'):''))
 }else if(k==='paperCheck'||k==='improvePlan'||k==='draftMore'){
 if(a.busy){toast('Finish the current request first.');return true}
 targetPaper=exam();go('copilot','','root')
 if(k==='draftMore')prepare('Draft 3 questions on '+targetPaper.subject)
 else mentorSend((k==='paperCheck'?'Check readiness for ':'Review and refine ')+targetPaper.name,k==='paperCheck'?'readiness':'revise')
 }else if(k==='reviseItem'){
 const v=activePlan().items[i]
 sheet('editDraft','Edit question','<label for="planStem">Question</label><textarea id="planStem" rows="3">'+txt(v.t)+'</textarea>'+v.o.map((o,j)=>field('Option '+'ABCD'[j],'planOpt'+j,o)).join('')+select('Correct answer','planKey',[...'ABCD'],'ABCD'[v.k])+field('Explanation','planWhy',v.why)+gap+primary('saveRevision:'+i,'Update plan','check'))
 }else if(k==='saveRevision'){
 const v=activePlan().items[i],o=[0,1,2,3].map(j=>val('planOpt'+j))
 if(!val('planStem')||o.some(t=>!t)||new Set(o).size!==4){toast('Enter a question and four distinct options.');return true}
 Object.assign(v,{t:val('planStem'),o,k:$('#planKey').selectedIndex,why:val('planWhy')})
 close()
 const row=$('#use'+i).closest('.reviewItem')
 row.querySelector('summary').innerHTML=rich(v.t)
 row.querySelector('details').innerHTML='<summary>'+rich(v.t)+'</summary>'+inspect({...v,t:'Choices'})+second('reviseItem:'+i,'Edit question','edit')
 }else return false
 return true
}
