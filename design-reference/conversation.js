// Conversation and navigation
const chatTitle=c=>c.title||c[0]?.[0].split(/\s+/).slice(0,7).join(' ')||'New conversation'
const chatList=()=>[acct().chat,...acct().history]
const quoteLine=(q,closeable=false)=>q?`<div class="quoted">${icon('undo',16)}<span class="grow"><b>${q.who}</b><span>${txt(q.text)}</span></span>${closeable?circ('clearQuote','x','Remove reply','tiny'):''}</div>`:''
function copilot(a){
 const top=`<div class="top aiBar">${circ('chatMenu','sidebar','Chat menu')}<h3>Copilot</h3>${circ('newChat','edit','New chat')}</div>`
 const form=`<div class="askWrap"><div id="suggestions"></div><div class="askBox">
 ${teacher()&&targetPaper?paperContext():''}<div id="quoteLine">${quoteLine(a.quoting,true)}</div>
 ${attached?btn('detach',icon('file-plus',16)+txt(attached)+icon('x',16),'fileToken'):''}
 <textarea id="ask" rows="1" maxlength="3000" placeholder="Ask Copilot…" aria-label="Ask Copilot">${txt(a.unsent||'')}</textarea>
 <div class="row">${teacher()?circ('attachment','plus','Attach a question file'):circ('quick:audit-school','shield','School overview')}${btn('commands',icon('sliders',17)+'Tools','toolPick')}${btn('chatMenu',icon('clock',18),'recentChat','Chat history')}${sendKey(a)}</div></div>
 <input type="file" id="uploadChat" style="display:none" accept=".csv,.txt,.docx,.pdf,.json"></div>`
 return frame(top,(a.chat.length?a.chat.map(turn).join(''):a.busy?'':welcomeAI())+'<div id="thinking" aria-live="polite"></div>',form+nav(),'pilot conversation')
}
function sendKey(a){return circ(a.busy?'cancelWork':'send',a.busy?'stop':'arrow-right',a.busy?'Stop generating':'Send message','send'+(a.busy?' halt':''))}
function aiAfter(){
 startWelcome()
 document.querySelectorAll('.dots').forEach(runParticles)
 if(page==='copilot'){
 if(acct().busy)showWork(acct())
 const ask=$('#ask')
 if(ask?.value)ask.dispatchEvent(new Event('input',{bubbles:true}))
 }
 if(page==='library'||page==='toolbox'){
 motion($('.screen'),[{transform:page==='library'?'translateX(-70%)':'translateY(100px)',opacity:.3},{transform:'none',opacity:1}],390)
 document.querySelectorAll('.chatRow,.toolRow').forEach((el,j)=>motion(el,[{transform:'translateY(12px)',opacity:0},{transform:'none',opacity:1}],360,38*min(j,10)))
 }
}
function messageText(t,who){return who==='me'?t[0]:t[1]+(t[4]?.plan?'\n'+t[4].plan.title+' · '+quantity(t[4].plan.items.length,'question'):'')}
function turn(t,i){
 const [prompt,reply,task,key,d={}]=t,p=d.plan,latest=i===acct().chat.length-1&&!acct().busy
 return `<article class="turn" data-turn="${i}"><div class="bubble" tabindex="0" data-msg="me" aria-label="Your message. Hold for actions">${quoteLine(d.quote)}${txt(prompt)}</div>
 <div class="reply" tabindex="0" data-msg="ai" aria-label="Copilot reply. Hold for actions">${rich(reply)}</div>
 ${d.metrics?stats(...d.metrics):''}${d.form?quickForm(d.form,i):''}${p?planCard(p,i):''}
 ${task&&!p&&!d.form&&!d.next?second(task,d.label||'Open details','arrow-up-right','jumpTask'):''}
 <div class="responseBar">${[['copyReply','copy','Copy reply'],['quoteReply','undo','Reply'],['speak','activity','Read aloud'],['feedback','star','Rate answer'],['responseMenu','more','More actions']].map(([a,ic,l])=>btn(a+':'+i,icon(ic,17),'',l)).join('')}</div>
 ${latest?followUI(t,i):''}</article>`
}
function planCard(p,i){
 const ready=p.phase==='Review',working=p.phase==='Working',done=p.phase==='Complete'
 const steps=[p.modify?'Read the paper':p.target?'Open the draft':'Set up the draft',p.modify?'Apply edits':'Add questions','Verify the keys']
 return `<section class="planPanel aiPlan"><div class="spread"><span class="planTag">${icon('layers',15)} Exam plan</span>${tag(ready?'For approval':p.phase)}</div><h3>${txt(p.title)}</h3><small>${txt(p.cls)} · ${quantity(p.items.length,'question')} · ${p.mins} min</small>
 ${working?`<div class="planWork">${sparkCanvas(['page','book','tick'][p.step],true)}<b>${steps[p.step]}</b><span>${p.step+1}/3</span></div>${progress((p.step+1)*33.333)}`:ready?`<ol>${steps.map((t,j)=>`<li><span>${j+1}</span>${t}</li>`).join('')}</ol>`:''}
 <div class="planButtons">${ready?second('cancelPlan:'+i,'Discard')+primary('reviewPlan:'+i,'Review plan','arrow'):working?second('cancelPlan:'+i,'Stop','stop'):done?second('undoPlan:'+i,'Undo','undo')+primary('openPlan:'+i,'Open draft','arrow'):''}</div></section>`
}
function libraryScreen(){
 const a=acct()
 return sub('Chats',`<div class="libraryFind">${icon('search',18)}<input id="threadSearch" type="search" placeholder="Search chats and messages" aria-label="Search chats"></div>`+
 cell('newChat','edit','New chat')+cell('commands','sliders','Tools')+cell('go:favorites','star','Saved prompts','',tag(a.prompts.length))+
 '<div id="threads">'+threadRows('')+'</div>',btn('go:memory',avatar(profiles[role][0])+`<span class="grow"><b>${txt(profiles[role][0])}</b><small>Memory & preferences</small></span>`+icon('settings',20),'aiAccount'))
}
function threadRows(s){
 const rows=chatList().map((c,j)=>[c,j]).filter(([c])=>c.length&&(chatTitle(c)+' '+c.map(t=>t[0]+' '+t[1]).join(' ')).toLowerCase().includes(s.toLowerCase()))
 return [true,false].map(pin=>{
 const group=rows.filter(([c])=>!!c.pin===pin)
 return group.length?subtitle(pin?'Pinned':'Recent')+group.map(([c,j])=>`<div class="chatRow ${j?'':'current'}">${btn('thread:'+j,'<b>'+txt(chatTitle(c))+'</b><small>'+(j?'':'Current · ')+txt(c[c.length-1][1].slice(0,52))+'</small>','grow')}${circ('threadMore:'+j,'more','Conversation options')}</div>`).join(''):''
 }).join('')||hintLine(s?'No chats found.':'Your conversations will appear here.')
}
function favoritesScreen(){
 return sub('Saved prompts',acct().prompts.map((v,j)=>`<div class="chatRow">${btn('promptUse:'+j,txt(v),'grow')}${circ('removePrompt:'+j,'trash','Remove saved prompt')}</div>`).join('')||note('Press and hold a message you sent, then choose Save prompt.'))
}
let toolCategory=0
const toolGroups=()=>teacher()?['All','Exams','Students','Insights']:['All','School','People','Insights']
function toolCategoryOf(id){
 if(teacher())return ['generate','blueprint','forms','doctor','readiness','invigilate','forensics'].includes(id)?1:['remediate','brief-parent','remarks','at-risk','promote'].includes(id)?2:3
 return ['approvals','promote','teachers','classes','admins','students','handover'].includes(id)?2:['principal','compare','usage-insights','brief','logs','web'].includes(id)?3:1
}
function toolsPanel(){
 return sub('Copilot tools',`<div class="libraryFind">${icon('search',18)}<input id="toolFind" type="search" aria-label="Search tools" placeholder="Find a tool or command"></div><div class="scrollPills categories">${toolGroups().map((t,j)=>chip('toolTab:'+j,t,j===toolCategory)).join('')}</div><div id="toolResults">${toolList('')}</div>`)
}
function toolList(s){
 const favorite=['blueprint','readiness','generate','forms','brief','audit-school','approvals']
 const all=toolsForRole().filter(t=>(!toolCategory||toolCategoryOf(t[0])===toolCategory)&&('/'+t.slice(0,3).join(' ')).toLowerCase().includes(s.toLowerCase()))
 const row=t=>btn('skill:'+t[0],tile(commandIcon(t))+`<span class="grow"><b>${txt(t[1])}</b><small>${txt(t[2])}</small></span>${icon('chevron-right',16)}`,'toolRow')
 return (s||toolCategory?all.map(row).join(''):`<div class="toolTiles">${favorite.map(id=>all.find(t=>t[0]===id)).filter(Boolean).slice(0,4).map(t=>btn('skill:'+t[0],icon(commandIcon(t),22)+'<b>'+txt(({blueprint:'Plan an exam',generate:'Draft questions',forms:'Create Form B',readiness:'Check a paper'})[t[0]]||t[1])+'</b><small>/'+t[0]+'</small>')).join('')}</div>`+subtitle('More tools')+all.filter(t=>!favorite.map(id=>all.find(t=>t[0]===id)).filter(Boolean).slice(0,4).includes(t)).map(row).join(''))||hintLine('No matching tools.')
}
function followUI(t,i){
 const d=t[4],p=d.plan
 if(d.form||d.dismissed||p&&p.phase!=='Complete')return ''
 const options=p?[['Check readiness','auditCreated'],['View papers','nav:papers']]:d.suggestions
 if(d.next)return `<div class="followPrompt"><b>${txt(d.next[0])}</b><div>${btn('yesFollow:'+i,'Yes'+icon('arrow-right',15))}${btn('noFollow:'+i,'No')}</div></div>`
 return options?`<div class="paths">${options.slice(0,2).map(([s,cmd])=>btn(cmd,icon('arrow-up-right',16)+txt(s))).join('')}</div>`:''
}
function withContext(t,prompt,key,a){
 let d=t[4],id=t[3]
 const lower=prompt.toLowerCase()
 if(!key&&teacher()&&/^(open|go to)\b/.test(lower)){
 const dest=[['import','go:import'],['classes','nav:classes'],['paper','nav:papers'],['results','go:reports'],['live','go:live']].find(([key])=>lower.includes(key))
 if(dest)return askOpen(dest)
 }
 function askOpen([name,cmd]){t[1]='You can continue in '+(name==='paper'?'Papers':name==='live'?'Live support':name)+'.';t[2]=cmd;d.label='Open '+name;delete d.metrics}
 if(d.plan||d.adminNext)return
 const ask=(text,question,cmd)=>{t[1]=text;t[2]='';d.next=[question,cmd];delete d.metrics}
 if(!key&&/^(how |where |can i |how do )/.test(lower)){
 if(/import|upload/.test(lower))return ask('In Papers, choose Import questions. Add a document or paste the questions. Review the four choices and answer key for each item, then import the ones you want.','Open the import screen?','go:import')
 if(/result|grade|score/.test(lower))return ask('Open Results & grades and select a student’s result. Check the script, then choose Release result if your school allows it.','Open Results & grades?','go:reports')
 if(/student|register/.test(lower)&&teacher())return ask('Open Classes, choose your class and tap +. Enter the student’s details and select their track. Your school may require approval.','Open your classes?','nav:classes')
 if(/live|pause|time/.test(lower))return ask('Open Live support and select a student. Choose Pause or adjust the remaining time. Resume requests appear in the Requests filter.','Open live support?','go:live')
 if(/exam|paper|question/.test(lower))return ask('In Papers, tap + and choose Blank paper. Enter the class, subject and timing. Use Structure for sections and groups, then add questions and review the answer key.','Open a new paper?','go:create')
 }
 if(/^(hi|hello|hey|good (morning|afternoon|evening))\b/i.test(prompt)&&!key){
 t[1]='Hello, '+profiles[role][0].split(' ')[0]+'. What would you like to work on?';t[2]=''
 d.suggestions=teacher()?[['Plan an exam','planWizard'],['Daily briefing','quick:brief']]:[['School overview','quick:audit-school'],['Approvals','quick:approvals']];return
 }
 if(id==='readiness'||id==='doctor')d.next=[id==='readiness'?'Open the paper to review it?':'Review your exam papers?',t[2]]
 else if(id==='invigilate'||id==='forensics')d.next=['Open live support?','go:live']
 else if(id==='promote')d.next=['Review class progression?','go:progression']
 else if(id==='brief')d.suggestions=teacher()?[['Check a draft','quick:readiness'],['Review class scores','queryScores']]:[['Check registrations','quick:approvals'],['School overview','quick:audit-school']]
 else if(admin()&&id==='remediate')d.next=['Open class analytics?','go:analytics']
 else if(['scores','remarks','brief-parent','compare','at-risk','remediate'].includes(id))d.suggestions=id==='remediate'?[['Draft a quiz','planWizard'],['Class analytics','go:analytics']]:[['Plan a class review','quick:remediate'],['Class analytics','go:analytics']]
 else if(!id&&teacher()){t[1]='Choose a task or give me an exam title, subject and class to start a paper.';t[2]='';d.suggestions=[['Browse tools','commands'],['Plan a paper','planWizard']]}
 else if(t[2]){
 const nextLabel={'go:cloud':'Open the school cloud?','go:analytics':'Open the analytics dashboard?','go:reports':'Review results and grades?','go:entrance':'Open Common Entrance?','go:importStatus':'Review changes waiting for import?','go:pendingList':'Review student registrations?','go:logs':'Open the activity log?','go:settings':'Review school settings?','nav:papers':'Browse exam papers?','nav:people':'Open the school directory?','teachers':'Open the teacher directory?','attachment':'Would you like to attach a file?','commands':'Explore Copilot tools?'}
 d.next=[nextLabel[t[2]]||'Would you like to open the details?',t[2]]
 }
}
function newForm(kind){
 const a=acct()
 if(a.busy)return
 attached='';attachedItems=[]
 if(page!=='copilot')go('copilot','','root')
 const source=targetPaper||papers.find(p=>!p.live)||papers[0]
 const review=['readiness','forms'].includes(kind)
 const text=({blueprint:'Plan an exam',generate:'Draft questions',forms:'Create a parallel Form B',readiness:'Check a paper'})[kind]
 a.chat.push([text,review?'Choose the source paper.':'Fill in the details and I’ll prepare a plan for review.','',kind,{form:{kind,source,cls:classroom,subject:source?.subject||'Biology',name:'',n:3,mins:20}}])
 targetPaper=null;render('still');revealTurn(a.chat.length-1)
}
function quickForm(f,i){
 if(f.closed)return '<div class="closedForm">'+icon(f.closed==='Cancelled'?'x':'check',16)+txt(f.closed)+'</div>'
 const choose=['readiness','forms'].includes(f.kind)
 const prop=id=>'qf'+i+id
 const options=choose?select('Source paper',prop('source'),papers.map(p=>p.name+' · '+p.cls),f.source?.name+' · '+f.source?.cls):field('Paper title · Optional',prop('name'),f.name,'e.g. Midterm')+duo(select('Subject',prop('subject'),subjects,f.subject),select('Class',prop('cls'),classes,f.cls))+duo(field('Questions',prop('n'),f.n,'','number','min="1" max="180"'),field('Minutes',prop('mins'),f.mins,'','number','min="1" max="600"'))
 return `<div class="quickForm" data-form="${i}"><div class="spread"><b>${choose?'Paper selection':'Exam details'}</b>${circ('closeForm:'+i,'x','Cancel form','tiny')}</div>${options}${f.kind==='forms'?hintLine('Creates a separate draft with reordered options and updated answer keys.'):''}<div class="formProblem" role="alert"></div>${primary('sendForm:'+i,f.kind==='readiness'?'Run check':'Prepare plan','arrow-right')}</div>`
}
document.addEventListener('input',({target:t})=>{
 if(t.id==='toolFind')$('#toolResults').innerHTML=toolList(t.value)
 if(t.id==='threadSearch')$('#threads').innerHTML=threadRows(t.value)
 const card=t.closest('.quickForm')
 if(card){
 const j=card.dataset.form,k=t.id.slice(3+j.length)
 acct().chat[j][4].form[k]=k==='source'?papers[t.selectedIndex]:t.value
 card.querySelector('.formProblem').textContent=''
 }
})
function submitInline(i){
 const a=acct(),f=a.chat[i][4].form
 if(a.busy||f.closed)return
 const fail=s=>$('[data-form="'+i+'"] .formProblem').textContent=s
 let prompt
 if(f.kind==='readiness'||f.kind==='forms'){
 const p=f.source
 if(!papers.includes(p)||!listing(p).length)return fail('Choose a paper that has questions.')
 if(f.kind==='readiness')targetPaper=p
 else planSeed={parallel:p,cls:p.cls,subject:p.subject||'Biology',mins:p.mins,title:p.name+' · Form B',n:listing(p).length}
 prompt=(f.kind==='readiness'?'Check ':'Create Form B for ')+p.name
 }else{
 const n=Number(f.n),mins=Number(f.mins)
 if(!Number.isInteger(n)||n<1||n>180||!Number.isInteger(mins)||mins<1||mins>600)return fail('Use 1–180 questions and 1–600 minutes.')
 planSeed={title:f.name.trim(),subject:f.subject,cls:f.cls,n,mins}
 prompt='Plan '+quantity(n,f.subject+' question')+' for '+f.cls+' in '+mins+' minutes.'
 }
 f.closed='Details submitted';render('still');mentorSend(prompt,f.kind)
}
function runReply(a,reply){
 const chat=a.chat,d=reply[4],key=reply[3],paper=!!d.plan
 d.quote=a.quoting;a.quoting=null
 const stages=paper?d.plan.modify?[['page','Reading the draft'],['lens','Comparing questions'],['tick','Checking keys']]:[['atom','Planning the paper'],['book','Selecting questions'],['tick','Checking keys']]:
 key==='readiness'?[['page','Reading questions'],['lens','Reviewing choices'],['tick','Checking timing']]:
 d.metrics||['scores','compare','at-risk'].includes(key)?[['lens','Finding records'],['chart','Reviewing results'],['page','Preparing summary']]:[['knot','Thinking'],['atom','Connecting details'],['page','Preparing reply']]
 attached='';attachedItems=[];a.unsent='';a.busy=true;targetPaper=null
 a.work={prompt:reply[0],stages,step:0,quote:d.quote}
 const ask=$('#ask');ask.value='';ask.style.height='';$('.contextBlock')?.remove();$('.fileToken')?.remove();$('#quoteLine').innerHTML='';$('#suggestions').innerHTML=''
 $('.askBox .send').outerHTML=sendKey(a)
 const empty=$('.aiWelcome'),old=empty?.querySelector('canvas'),rect=old?.getBoundingClientRect(),askRect=ask.getBoundingClientRect()
 empty?.remove();document.querySelectorAll('.followPrompt,.paths').forEach(el=>el.remove())
 showWork(a)
 const bubble=$('#thinking .bubble'),canvas=$('#thinking canvas')
 motion(bubble,[{transform:'translateY('+max(0,askRect.top-bubble.getBoundingClientRect().top)+'px) scale(.89)',opacity:.2},{transform:'none',opacity:1}],490)
 if(rect){
 const end=canvas.getBoundingClientRect()
 motion(canvas,[{transform:`translate(${rect.left+rect.width/2-end.left-end.width/2}px,${rect.top+rect.height/2-end.top-end.height/2}px) scale(2.7)`,opacity:.55},{transform:'none',opacity:1}],590)
 }
 const next=()=>{
 if(++a.work.step<3){showWork(a);a.timer=setTimeout(next,reduce.matches?70:paper?810:520);return}
 a.busy=false;a.work=null;chat.push(reply);learnTopic(a,reply)
 if(page==='copilot'&&acct()===a&&a.chat===chat){
 const thinking=$('#thinking')
 const panel=$('.scroll'),oldY=panel.scrollTop
 const node=document.createElement('template');node.innerHTML=turn(reply,chat.length-1)
 const el=node.content.firstChild
 thinking.before(el);thinking.innerHTML='';$('.askBox .send').outerHTML=sendKey(a)
 panel.scrollTop=oldY;animateReply(el)
 ;[...el.children].slice(1).forEach((v,j)=>motion(v,[{opacity:0,transform:'translateY(13px)'},{opacity:1,transform:'none'}],415,j*120))
 if(panel.scrollHeight-oldY-panel.clientHeight>30)el.scrollIntoView({block:'start',behavior:reduce.matches?'instant':'smooth'})
 }
 }
 a.timer=setTimeout(next,reduce.matches?70:paper?870:640)
}
function showWork(a){
 const w=a.work,thinking=$('#thinking')
 if(!thinking||acct()!==a)return
 const [shape,line]=w.stages[w.step]
 if(!thinking.querySelector('canvas')){
 thinking.innerHTML=`<div class="bubble">${quoteLine(w.quote)}${txt(w.prompt)}</div><div class="aiWorking">${sparkCanvas(shape,true)}<div class="workStatus"></div></div>`
 runParticles(thinking.querySelector('canvas'))
 $('.scroll').scrollTop=999999
 }
 thinking.querySelector('canvas').morph(shape)
 const item=thinking.querySelector('.workStatus')
 item.innerHTML='<b>'+line+'</b><span>'+[0,1,2].map(j=>'<i class="'+(j<=w.step?'lit':'')+'"></i>').join('')+'</span>'
 motion(item.firstChild,[{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],300)
}
let msgRef,pressTimer,pressPoint,heldUntil=0,threadRef
function msgMenu(i,who,target){
 const t=acct().chat[i]
 msgRef={i,who,text:messageText(t,who)}
 const entries=[['copyText','copy','Copy text'],['selectText','doc','Select text'],['replyText','undo','Reply'],...(who==='me'?[['reuseText','edit','Edit & resend'],['saveText','star','Save prompt']]:[['readText','activity','Read aloud'],['exportText','download','Export reply'],['retryText','refresh','Ask again']])]
 const rect=target.getBoundingClientRect(),glass=$('#glass').getBoundingClientRect(),scale=glass.height/$('#glass').clientHeight
 const top=(rect.top-glass.top)/scale
 returnFocus=target;popup='message';app.inert=true
 overlay.innerHTML=`<div class="messageMenu" role="dialog" aria-label="Message actions"><div>${txt(msgRef.text.slice(0,88))}${msgRef.text.length>88?'…':''}</div>${entries.map(([cmd,ic,label])=>btn(cmd,icon(ic,18)+label)).join('')}</div>`
 const panel=$('.messageMenu')
 panel.style.top=max(12,min(top-12,$('#glass').clientHeight-panel.offsetHeight-20))+'px'
 panel.style[who==='me'?'right':'left']='18px'
 panel.querySelector('button').focus({preventScroll:true})
 motion(panel,[{opacity:0,transform:'scale(.89)'},{transform:'scale(1.018)',offset:.7},{opacity:1,transform:'none'}],310)
}
function beginMessage(t){
 if(!t?.isConnected||popup)return
 msgMenu(+t.closest('.turn').dataset.turn,t.dataset.msg,t)
}
document.addEventListener('pointerdown',e=>{
 const t=e.target.closest('.turn [data-msg]')
 clearTimeout(pressTimer)
 if(!t||e.button!==0||popup)return
 pressPoint={x:e.clientX,y:e.clientY}
 pressTimer=setTimeout(()=>{heldUntil=performance.now()+410;beginMessage(t)},450)
})
document.addEventListener('pointermove',e=>{
 if(pressPoint&&Math.hypot(e.clientX-pressPoint.x,e.clientY-pressPoint.y)>10)clearTimeout(pressTimer)
})
for(const k of ['pointerup','pointercancel','scroll'])document.addEventListener(k,()=>{clearTimeout(pressTimer);pressPoint=null},true)
document.addEventListener('contextmenu',e=>{
 const t=e.target.closest('[data-msg]')
 if(t){e.preventDefault();clearTimeout(pressTimer);beginMessage(t)}
})
document.addEventListener('click',e=>{if(performance.now()<heldUntil&&popup==='message'&&e.target===overlay){e.stopImmediatePropagation();e.preventDefault()}},true)
document.addEventListener('keydown',e=>{
 if(e.target.matches('[data-msg]')&&['Enter',' ','ContextMenu'].includes(e.key)){e.preventDefault();beginMessage(e.target)}
})
function copyMessage(text){
 const fallback=()=>{sheet('text','Select text','<textarea id="copySelection" rows="7" readonly>'+txt(text)+'</textarea>');$('#copySelection').select()}
 if(navigator.clipboard?.writeText)navigator.clipboard.writeText(text).then(()=>toast('Copied')).catch(fallback)
 else fallback()
}
function conversationAction(k,x,i,el){
 const a=acct()
 if(student())return false
 if(a.busy&&['newChat','promptUse','useCheck','useRevise','useDraft','useVersion','send','quick','skill','retryText','sendForm','planWizard','draftAssist','queryScores','attachment','auditCreated'].includes(k)){toast('Stop the current response first.');return true}
 switch(k){
 case 'attachment':if(!teacher())return false;go('attachView');break
 case 'browseQuestions':back();$('#uploadChat').click();break
 case 'contextPaper':openContext(i);break
 case 'dropContext':targetPaper=null;$('.contextBlock')?.remove();break
 case 'useVersion':case 'useCheck':close();newForm(k==='useVersion'?'forms':'readiness');break
 case 'useRevise':case 'useDraft':close();current=papers.indexOf(targetPaper);act(k==='useDraft'?'draftMore':'improvePlan');break
 case 'chatMenu':go('library');break
 case 'newChat':
 if(a.chat.length)a.history.unshift(a.chat)
 a.chat=[];a.quoting=null;a.unsent='';attached='';targetPaper=null;go('copilot','','root');break
 case 'threadMore':threadRef=chatList()[i];sheet('chatOptions','Conversation',cell('threadPin','star',threadRef.pin?'Unpin':'Pin chat')+cell('threadName','edit','Rename')+cell('threadDelete','trash','Delete'));break
 case 'threadName':sheet('nameChat','Rename chat',field('Chat title','threadTitle',chatTitle(threadRef))+gap+primary('changeTitle','Save','check'));break
 case 'changeTitle':if(!val('threadTitle')){toast('Enter a title.');break}threadRef.title=val('threadTitle');close();repaint();break
 case 'threadDelete':sheet('delete','Delete conversation?',hintLine('Saved prompts will be kept.')+primary('eraseThread','Delete chat','trash'));break
 case 'eraseThread':
 if(threadRef.some(t=>t[4].plan?.phase==='Working')||a.busy&&threadRef===a.chat){toast('Stop the task before deleting.');break}
 forgetTopics(threadRef)
 if(threadRef===a.chat){a.chat=[];a.quoting=null;a.unsent=''}else a.history=a.history.filter(c=>c!==threadRef)
 close();repaint();break
 case 'threadPin':threadRef.pin=!threadRef.pin;close();repaint();break
 case 'thread':
 if(i&&a.busy){toast('Stop the current response before switching.');break}
 if(i){const chat=a.history.splice(i-1,1)[0];if(a.chat.length)a.history.unshift(a.chat);a.chat=chat;a.quoting=null;a.unsent='';attached='';targetPaper=null}
 go('copilot','','root');break
 case 'promptUse':go('copilot','','root');prepare(a.prompts[i]);break
 case 'removePrompt':a.prompts.splice(i,1);repaint();break
 case 'commands':toolCategory=0;go('toolbox');break
 case 'toolTab':
 toolCategory=i;document.querySelectorAll('.categories button').forEach((b,j)=>{b.classList.toggle('chosen',j===i);b.setAttribute('aria-pressed',j===i)})
 $('#toolResults').innerHTML=toolList(val('toolFind'));motion($('#toolResults'),[{opacity:.1,transform:'translateY(12px)'},{opacity:1,transform:'none'}]);break
 case 'skill':{
 const t=toolsForRole().find(v=>v[0]===x);if(!t)break
 if(page!=='copilot')go('copilot','','root')
 if(teacher()&&['blueprint','generate','readiness','forms'].includes(x)){a.unsent='';newForm(x)}
 else if(t[3]==='fill')prepare(t[4])
 else respond(t[4],t[0])
 break}
 case 'planWizard':if(!teacher())return false;newForm('blueprint');break
 case 'sendForm':submitInline(i);break
 case 'closeForm':a.chat[i][4].form.closed='Cancelled';repaint();break
 case 'quick':if(teacher()&&x==='readiness'){newForm(x);break}return false
 case 'send':{
 const msg=val('ask')
 if(!msg)return false
 if(teacher()&&!attached&&/^\/?(generate |make |create )?(a )?form[s ]+b?\s*(version )?(of |for )?/i.test(msg)){
 const paper=thatPaper(msg);if(paper)targetPaper=paper
 a.unsent='';newForm('forms');break
 }
 const key=msg.slice(1).toLowerCase()
 if(teacher()&&msg.startsWith('/')&&['forms','blueprint','generate','readiness'].includes(key)){a.unsent='';newForm(key);break}
 const latest=a.chat.at(-1)
 if(latest?.[4].next&&!latest[4].dismissed&&/^(yes|no)( please)?[.!]?$/i.test(msg)){
 a.unsent='';$('#ask').value='';act((/^yes/i.test(msg)?'yesFollow:':'noFollow:')+(a.chat.length-1));break
 }
 return false}
 case 'yesFollow':case 'noFollow':{
 const d=a.chat[i][4];d.dismissed=true
 $('.followPrompt')?.remove()
 if(k==='yesFollow')act(d.next[1]);break}
 case 'queryScores':respond('Show my class scores','scores');break
 case 'auditCreated':targetPaper=a.chat.at(-1)[4].plan.result;respond('Check '+targetPaper.name,'readiness');break
 case 'responseMenu':msgMenu(i,'ai',el.closest('.turn').querySelector('.reply'));break
 case 'copyText':case 'copyReply':close();copyMessage(k==='copyText'?msgRef.text:messageText(a.chat[i],'ai'));break
 case 'selectText':sheet('text','Select text','<textarea readonly rows="8" id="copySelection">'+txt(msgRef.text)+'</textarea>'+gap+primary('copyRange','Copy selection','copy'));$('#copySelection').focus();$('#copySelection').select();break
 case 'copyRange':{const box=$('#copySelection'),s=box.value.slice(box.selectionStart,box.selectionEnd);if(!s){toast('Select text to copy.');break}close();copyMessage(s);break}
 case 'replyText':case 'quoteReply':
 a.quoting=k==='replyText'?{text:msgRef.text,who:msgRef.who==='me'?'You':'Copilot'}:{text:messageText(a.chat[i],'ai'),who:'Copilot'}
 close();$('#quoteLine').innerHTML=quoteLine(a.quoting,true);$('#ask').focus();break
 case 'clearQuote':a.quoting=null;$('#quoteLine').innerHTML='';break
 case 'saveText':close();act('bookmark:'+msgRef.i);break
 case 'reuseText':prepare(msgRef.text);$('#ask').dispatchEvent(new Event('input',{bubbles:true}));break
 case 'readText':case 'exportText':close();act((k==='readText'?'speak:':'downloadTurn:')+msgRef.i);break
 case 'retryText':{close();const t=a.chat[msgRef.i];if(t[4].form)newForm(t[4].form.kind);else if(t[4].plan)prepare(t[0]);else respond(t[0],t[3]);break}
 case 'cancelWork':clearTimeout(a.timer);a.unsent=a.work.prompt;a.quoting=a.work.quote;a.busy=false;a.work=null;render('still');toast('Response stopped');break
 default:return false
 }
 return true
}
function updatePlanTurn(which,plan){
 const panel=$('[data-turn="'+which+'"] .aiPlan')
 if(!panel)return
 const canvas=panel.querySelector('canvas')
 if(canvas&&plan.phase==='Working'){
 canvas.morph(['page','book','tick'][plan.step])
 const label=panel.querySelector('.planWork b')
 label.textContent=['Set up the draft',plan.modify?'Apply edits':'Add questions','Verify the keys'][plan.step]
 motion(label,[{opacity:.1,transform:'translateY(6px)'},{opacity:1,transform:'none'}],350)
 panel.querySelector('.planWork span').textContent=(plan.step+1)+'/3'
 panel.querySelector('.progress span').style.width=(plan.step+1)*33.333+'%'
 return
 }
 const el=panel.closest('.turn'),t=acct().chat[which],scroller=$('.scroll'),bottom=scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight
 panel.outerHTML=planCard(plan,which)
 const next=el.querySelector('.aiPlan')
 motion(next,[{opacity:.25,transform:'translateY(8px)'},{opacity:1,transform:'none'}],410)
 if(which===acct().chat.length-1&&!acct().busy){
 el.insertAdjacentHTML('beforeend',followUI(t,which))
 if(bottom<64)scroller.scrollTo({top:scroller.scrollHeight,behavior:reduce.matches?'instant':'smooth'})
 }
}
function attachView(){
 return sub('Add context',title('What should I use?')+btn('browseQuestions',icon('upload',24)+'<b>Upload questions</b><small>PDF, Word, CSV, JSON or text · 8 MB</small>','dropFile')+cell('go:favorites','star','Saved prompts')+subtitle('Your papers')+hintLine('Choose a paper to check it or prepare a second version.')+papers.map((p,j)=>cell('contextPaper:'+j,'doc',txt(p.name),txt(p.cls)+' · '+quantity(listing(p).length,'question'))).join(''))
}
function paperContext(){
 const p=targetPaper
 return `<div class="contextBlock">${tile('doc')}<b class="grow">${txt(p.name)}</b>${circ('dropContext','x','Remove paper','tiny')}</div>`
}
function openContext(i){
 targetPaper=papers[i];attached='';attachedItems=[];go('copilot','','root')
 const p=targetPaper
 sheet('usePaper',txt(p.name),cell('useCheck','check-circle','Check readiness')+cell('useVersion','layers','Make a Form B draft')+(p.live?'':cell('useRevise','edit','Review and revise')+cell('useDraft','file-plus','Add questions')))
}
function animateReply(el){
 if(reduce.matches)return
 const text=el.querySelector('.reply')
 if(!text||text.children.length||text.innerText.length>900)return
 const words=text.textContent.match(/\S+\s*|\s+/g)||[]
 text.innerHTML=words.map((s,j)=>'<span style="animation-delay:'+Math.round(j*min(27,470/words.length))+'ms">'+txt(s)+'</span>').join('')
 text.classList.add('flowWords')
}
function thatPaper(s){return papers.slice().sort((a,b)=>b.name.length-a.name.length).find(p=>s.toLowerCase().includes(p.name.toLowerCase()))}
