function waveIcon(){return '<span class="waveIcon">'+[8,16,24,17,10].map((h,j)=>'<i style="--h:'+h+'px;--j:'+j+'"></i>').join('')+'</span>'}

const toolsForRole=()=>commands.filter(t=>t[5].includes(roles[role].toLowerCase()))
const commandIcon=t=>({globe:'search',spark:'activity',arrowRight:'arrow'})[t[6]]||t[6]
const commandRows=(q='')=>toolsForRole().filter(t=>t.slice(0,3).join(' ').toLowerCase().includes(q.replace(/^\//,'').toLowerCase())).map(t=>cell('skill:'+t[0],commandIcon(t),txt(t[1]),'/'+t[0]+' · '+txt(t[2]))).join('')||note('No matching tools.')
let targetPaper=null
function getReply(msg,key){
 const prompt=msg.toLowerCase(),target=targetPaper&&!targetPaper.live?targetPaper:null
 const subject=/math|algebra|equation|quantitative/.test(prompt)?'Mathematics':/english|vocab/.test(prompt)?'English Language':'Biology'
 const open=activePapers().length,avg=mean(),queue=pending.length
 const statsNow=[[open,'Papers'],[running().length+1,'Sittings'],[results.length,'Results']]
 const cmd=toolsForRole().find(t=>t[0]===key||prompt.startsWith('/'+t[0]+' ')||prompt==='/'+t[0]||prompt.startsWith(t[4].trim().toLowerCase()))
 const inferred=(admin()&&/approv/.test(prompt))?'approvals':/integrity|collusion/.test(prompt)?'forensics':/readiness|check.*key/.test(prompt)?'readiness':/live|invigilat/.test(prompt)?'invigilate':/lesson|review plan/.test(prompt)?'remediate':/draft|generate|question|quiz|exam paper|diagram/.test(prompt)?'generate':/score|result|grade/.test(prompt)?'scores':/brief/.test(prompt)?'brief':''
 const id=cmd?.[0]||inferred
 const answer=(r,task='',extra={})=>[msg,r,task,id,extra]
 const studentName=profiles[0][0]
 if(['generate','forms','ce-questions','blueprint'].includes(id)){
 const bank=subject==='Mathematics'?maths:subject==='English Language'?[jambQs[0],q('Choose the opposite of “scarce”.','Rare|Abundant|Tiny|Hidden',1),q('Which word is a verb?','Tall|Quickly|Learn|Blue',2)]:biology
 const quantity=Math.max(1,min(+(prompt.match(/\b\d+\b/)?.[0]||3),bank.length))
 const questions=bank.slice(0,quantity).map(v=>({...v,o:v.o.slice()}))
 if(id==='forms')questions.forEach(v=>{v.o.reverse();v.k=3-v.k})
 const title=subject+(id==='forms'?' · Form B':id==='ce-questions'?' · Entrance':' review')
 const prefs=acct().remember&&acct().memory.length?'\nYour preference · '+acct().memory[acct().memory.length-1]:''
 return answer((id==='blueprint'?'Start with recall, then move to interpretation and application.\n':'')+'I’ve prepared '+quantity+' multiple-choice question'+(quantity===1?'':'s')+' for review. Check the answers before adding them to a paper.'+prefs,'',{questions,title,target})
 }
 const auditPaper=targetPaper||target||papers.find(p=>!p.live)||papers[0]||{qs:[],name:'No papers'}
 const missing=auditPaper.qs.filter(v=>!v.o[v.k]).length
 const rows={
 brief:['You have '+open+' live papers. '+(admin()?queue+' students are waiting for approval.':'Review pending grades before releasing results.'),'go:live',{metrics:statsNow,label:'Live support'}],
 'audit-school':[schoolName+'\n'+queue+' registrations await review. Online access is '+(access[0]?'open':'paused')+'. '+syncLog.length+' cloud changes are waiting for import.','go:cloud',{metrics:statsNow,label:'School cloud'}],
 principal:['Board report · '+term+'\n'+pupils.length+' students and '+teachers.length+' teachers. '+open+' live papers.\nPriority for this term\nReview '+queue+' pending admissions and check assessment coverage.','go:analytics',{metrics:statsNow}],
 ce:['Set the entrance paper window and register candidates. There are '+ceApplicants.length+' candidates on file.','go:entrance'],
 cutoff:['At a 60% cutoff, a candidate needs 24 correct answers on a 40-question paper. Review ties before confirming admissions.','go:entrance'],
 'new-term':['1. Finalise grades.\n2. Import outstanding cloud changes.\n3. Check the desktop backup.\n4. Review eligible students before promotion.','go:importStatus'],
 coverage:['SS 3 · Exam coverage\n'+activePapers().map(p=>p.name+' · '+p.qs.length+' items').join('\n'),'nav:papers'],
 broadsheet:[studentName+' · SS 3\n'+released().map(v=>v.name+'   '+percent(v)+'%   '+grade(v)).join('\n'),'go:reports'],
 approvals:[queue?queue+' pending registrations\n'+pending.join('\n'):'There are no pending registrations.','go:pendingList',{label:'Review registrations'}],
 teachers:[teachers.length+' teachers\n'+teachers.join('\n'),'teachers'],
 students:['Review names, class assignments and usernames before you add students.','nav:people'],
 classes:['Current class list\n'+classes.join(' · '),'nav:people'],
 admins:['School administrators\n'+staff.join('\n'),'nav:people'],
 'usage-insights':['The highest activity this week was on Friday. Review term usage alongside exam schedules.','go:analytics',{metrics:statsNow}],
 subjects:['Your catalog includes '+subjects.join(', ')+'.','nav:papers'],
 'ce-staff':['Teacher access to Common Entrance is '+(policies[3]?'enabled.':'disabled.'),'go:settings'],
 handover:['Before reassigning a paper, check its class, live attempts and current owner.','nav:papers'],
 settings:[grading+' · '+term+'\nAnswer review is '+(policies[1]?'enabled.':'disabled.'),'go:settings'],
 logs:[audit.slice(0,4).join('\n'),'go:logs'],
 remediate:['Class review · 25 min\n1. Recall key terms together for 5 minutes.\n2. Pair students to explain a missed question for 10 minutes.\n3. Finish with three independent questions and review the answers.','nav:classes'],
 'brief-parent':['Dear parent,\n'+studentName+' has an average of '+avg+'% across released papers. Please review missed questions together this week.','go:reports'],
 remarks:[studentName+' · '+avg+'%\n'+(avg>=70?'Strong work this term. Keep practising unfamiliar questions.':'Revisit challenging topics and practise a little each day.'),'go:reports'],
 doctor:['Review distractors in '+auditPaper.name+'. '+auditPaper.qs.filter(v=>new Set(v.o).size<v.o.length).length+' questions repeat an option. More submissions are needed for item discrimination.','nav:papers'],
 forensics:['Review one focus warning for David John in Biology. A focus change alone cannot establish misconduct.',admin()?'go:logs':'go:live'],
 readiness:[auditPaper.name+'\n'+(auditPaper.qs.length?missing+' missing keys. '+Math.round(auditPaper.mins*60/auditPaper.qs.length)+' seconds per item. Check diagrams and passages before publishing.':'Add questions and answer keys before publishing.'),'paper:'+papers.indexOf(auditPaper)],
 'at-risk':[released().length?studentName+' has '+released().filter(v=>percent(v)<50).length+' released scores below 50%. Other students need more data.':'No scores have been released.','go:reports'],
 invigilate:[paused?'All sessions are paused.':'Review the active students and their remaining time.','go:live',{metrics:statsNow}],
 compare:['SS 3 has '+released().length+' released results. Another class needs released results before a comparison is available.','go:analytics'],
 promote:['Check eligibility and destination class for each student before confirming progression.','go:progression'],
 scores:[studentName+' averages '+avg+'% across '+released().length+' released papers.','go:reports'],
 web:['Live search is unavailable. Check an official curriculum or attach a reference document.','attachment',{label:'Attach reference'}]
 }
 return rows[id]?answer(...rows[id]):answer('I can help with '+(admin()?'approvals, access and school reports.':'papers, class reviews and exam readiness.')+' Choose a tool to get started.','commands',{label:'Explore tools'})
}
function respond(prompt,key=''){return mentorSend(prompt,key)}
function prepare(prompt){close();const ask=$('#ask');ask.value=prompt;acct().unsent=prompt;$('#suggestions').innerHTML='';ask.focus();ask.setSelectionRange(prompt.length,prompt.length)}
function assistantAction(k,x,i,el){
 const a=acct(),t=toolsForRole().find(t=>t[0]===x)
 if(['nav','go','leaveAccount','newChat','history','eraseChat'].includes(k)){
 if('speechSynthesis' in window&&window.speechSynthesis.speaking)speechSynthesis.cancel()
 targetPaper=null
 if(k!=='go')attached=''
 }
 if(page==='copilot'&&a.busy&&['again','send','newChat','chatMenu','quick','skill','follow'].includes(k))return true
 switch(k){
 case 'send':if(!val('ask')){$('#ask').focus();break}respond(val('ask'));break
 case 'quick':respond(({generate:'Draft 3 biology questions',readiness:'Check my draft paper',remediate:'Plan a class review'})[x]||t[4],x);break
 case 'draftAssist':targetPaper=exam();go('copilot','','root');prepare('Draft 3 questions on '+(targetPaper.subject||targetPaper.name));break
 case 'attachment':$('#uploadChat').click();break
 case 'detach':attachedItems=[];attached='';$('.fileToken')?.remove();break
 case 'feedback':sheet('feedback','Rate this response',field('What could be better?','feedbackText','','Optional')+gap+`<div class="row">${second('vote:no','Needs work')}${primary('vote:yes','Helpful','check')}</div>`);break
 case 'vote':a.rating={rating:x,text:val('feedbackText')};dismiss();toast('Thanks for your feedback');break
 case 'copyTurn':navigator.clipboard?.writeText(a.chat[i][1]).then(()=>toast('Copied')).catch(()=>toast('Select the reply to copy it.'));break
 case 'speak':if('speechSynthesis' in window){if(speechSynthesis.speaking)speechSynthesis.cancel();else{const u=new SpeechSynthesisUtterance(a.chat[i][1]);u.onerror=()=>toast('Read aloud unavailable.');speechSynthesis.speak(u)}}else toast('Read aloud unavailable.');break
 case 'downloadTurn':{
 const v=a.chat[i],d=v[4]
 const content=[v[1],...(d?.questions||[]).map((q,j)=>(j+1)+'. '+q.t+'\n'+q.o.join(' · ')+'\nAnswer · '+q.o[q.k])].join('\n\n')
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([content],{type:'text/plain'}));link.download='Reply.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);break}
 default:return false
 }
 return true
}
document.addEventListener('change',e=>{
 if(!teacher()&&e.target.id==='uploadChat'&&e.target.files.length){
 const file=e.target.files[0];if(file.size>10000000)return toast('Choose a file under 10 MB.')
 attached=file.name;repaint();$('#ask').focus()
 }
})
document.addEventListener('input',e=>{
 const v=(e.target.value||"").toLowerCase()
 if(e.target.id==='ask'){
 acct().unsent=e.target.value
 $('#suggestions').innerHTML=v.startsWith('/')&&!v.includes(' ')?commandRows(v):''
 }
 if(e.target.id==='searchTools')$('#commands').innerHTML=commandRows(v)
 if(e.target.id==='chatFind')document.querySelectorAll('[data-a^="history:"]').forEach(b=>b.style.display=b.textContent.toLowerCase().includes(v)?'':'none')
})
