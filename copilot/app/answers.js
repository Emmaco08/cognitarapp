const card=(tag,t,b,mark='')=>`<div class="card"><div class="spread"><span class="kicker">${tag}</span>${mark?'<span class="tag">'+mark+'</span>':''}</div><h3>${t}</h3>${b}</div>`
const para=t=>'<p class="words">'+t.split(' ').map((s,i)=>`<span style="--d:${min(i,32)*24}ms">${s}</span>`).join(' ')+'</p>'
const steps=(arr,k=arr.length)=>arr.map((t,i)=>`<div class="step" style="animation-delay:${i*65}ms"><span class="dot ${k>i?'done':i===k?'spin':''}">${k>i?icon('check',13):k===i?'':i+1}</span>${t}</div>`).join('')
const returnArrow='<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 4v7a4 4 0 0 0 4 4h12m-5-5 5 5-5 5" style="stroke-width:1.85"/></svg>'
function follow(...arr){
 const items=arr.filter(([a])=>!a.startsWith('tool:')||tool(a.slice(5))).slice(0,2)
 if(!items.length)return ''
 return '<section class="portalFollow"><div class="caption">To explore this further:</div><div class="portalGrid">'+items.map(([k,t],j)=>btn(k,text(t)+returnArrow,'portalCard','','style="--delay:'+(75+70*j)+'ms"')).join('')+'</div></section>'
}
const yesNo=q=>'<section class="decision"><p style="--delay:20ms">'+text(q)+'</p><div class="choices" style="--delay:95ms">'+btn('yes',returnArrow+'Yes')+btn('no',returnArrow+'No')+'</div></section>'
const paper=beam=>`<div class="paper ${beam?'beam':''}"><b>BIOLOGY &nbsp; / &nbsp; SS 3</b><p>1. Which organelle is the site of photosynthesis?</p>A. Nucleus &nbsp; B. Chloroplast<br>C. Ribosome &nbsp; D. Vacuole<p>2. What gas is released?</p>A. Oxygen &nbsp; B. Nitrogen<br>C. Hydrogen &nbsp; D. <span style="filter:blur(2px)">Carbon dioxide</span></div>`
let qs=['Which organelle is the site of photosynthesis?','What gas is released?'],unclear='',keys=['B','A'],amount=5,mins=20,revealed=false,handed=false,order=-1,limit=10,webSources=[
 ['OpenStax','Overview of Photosynthesis','Chloroplasts contain chlorophyll. Light energy drives the production of sugars.','https://openstax.org/books/biology-2e/pages/8-1-overview-of-photosynthesis'],
 ['OpenStax','The Light-Dependent Reactions','Splitting water provides electrons and releases oxygen.','https://openstax.org/books/biology-2e/pages/8-2-the-light-dependent-reactions-of-photosynthesis']]
const cite=i=>btn('source:'+i,i+1,'cite','Source '+(i+1))
const citations=()=>webSources.map(([org,t,s],i)=>btn('source:'+i,`<span class="dot">${i+1}</span><span class="grow">${t}<small>${org} · Biology 2e</small></span>${icon('arrow-up-right',17)}`,'source')).join('')
let rows=Array.from({length:36},(_,j)=>[j<4?['Amara O.','Femi A.','Joy O.','Tobi E.'][j]:'Student '+(j+1),60+j*7%34,68+j*9%30])
function grid(expand=false){
 let data=rows.map(r=>[...r,r[2]-r[1]]);if(order>=0)data.sort((a,b)=>b[order]-a[order])
 return `<div class="gridbox ${expand?'expand':''}"><div class="spread"><b>SS 3 · Biology</b>${expand?'36 students':ic('expand','external','Full table','sm',17)}</div><div class="over"><table><thead><tr>${['Student','Test 1','Test 2','Change'].map((t,i)=>'<th>'+(!i?t:btn('sort:'+i,t+(order===i?' ↓':'')))+'</th>').join('')}</tr></thead><tbody>${data.slice(0,limit).map(r=>'<tr>'+r.map((v,i)=>'<td>'+(i===3&&v>0?'+':'')+v+(i===1||i===2?'%':'')+'</td>').join('')+'</tr>').join('')}</tbody></table><small class="count">${min(limit,36)} of 36 students</small></div></div>`
}
const promptFor={draft:'Plan a Biology paper for SS 3',student:'Register a student in SS 3',research:'How do plants make food? Include sources.',table:'Compare my last two Biology tests.',scan:'Turn this worksheet into questions.',ready:'Check my latest draft',support:'Are any exams live?',brief:'What needs attention today?',remediate:'Suggest a revision activity',ce:'Review Common Entrance',approval:'Review registrations',school:'Show recent school activity',parallel:'Prepare a parallel paper',learn:'Use a table for my results.',general:'Can you help with my class?'}
const paths={
 student:[['people','Checking class access'],['school','Reading registration rules'],['plan','Preparing enrolment']],
 research:[['search','Finding biology sources'],['read','Reading two chapters'],['verify','Matching claims to sources']],
 scan:[['scan','Finding question blocks'],['read','Reading choices and diagrams'],['verify','Checking for missing text']],
 table:[['school','Finding SS 3 results'],['analyse','Comparing both tests'],['writing','Building your table']],
 draft:[['read','Reading the paper settings'],['plan','Planning the question mix'],['draft','Preparing a draft']],
 saving:[['verify','Checking permissions'],['saving','Saving your changes']],
 general:[['robot','Understanding your request'],['learn','Organising the details'],['writing','Writing a reply']]
}
function work(k,pos){
 const plan=paths[k]||paths.general
 return `<div class="work"><canvas></canvas><div><h4>${plan[pos][1]}</h4><small>${k==='research'?'Web search':k==='scan'?'Worksheet · Page 1':'Copilot'} · ${pos+1} of ${plan.length}</small></div></div><div id="tasks">${steps(plan.map(x=>x[1]),pos)}</div>${k==='scan'?paper(true):k==='research'&&pos?citations():''}`
}
function answer(k){
 const paperTitle=text(subject)+' · '+text(grade)
 const review=()=>card('Paper plan',paperTitle,`<p>${amount} questions · ${mins} min · Multiple choice</p>`+steps(['Check class and subject','Prepare questions and answer keys','Leave unpublished for review'],-1)+gap+pair('details','Edit plan','makeDraft','Prepare draft'),'Review')
 if(otherPrompts[k]||k==='restored')return special(k)
 switch(k){
 case 'draft':case 'ce':case 'parallel':return para('Here’s the plan. You can adjust it before I prepare the questions.')+review()
 case 'made':return card('Draft saved',paperTitle,`<p>${amount} questions · Only visible to staff</p>`+act('questions','Review questions'))+follow(['tool:ready','Check the answer keys','check-circle'])
 case 'student':return para('Who would you like to register?')+card('Registration','Student details',input('person','Full name','','Student name')+input('username','Username','','Choose a username')+input('grade','Class',grade)+line('policy','key','Initial password',policy==='auto'?'Generate a temporary password':'Set at handover')+act('checkStudent','Review registration'))
 case 'confirm':return card('Check details',text(learner),`<p>@${text(login)} · ${text(grade)}</p>`+line('policy','key','Initial password',policy==='auto'?'Generated after approval':'Set securely at handover')+note('The password will only appear in a private handover. It stays out of chat.')+gap+pair('editStudent','Edit','register',pendingAccess?'Send for review':'Register'))
 case 'created':return card('Student registered',text(learner),`<p>@${text(login)} · ${text(grade)}</p>`+act('handover','Sign-in details'),'Active')+follow(['tool:student','Register another student','users'])
 case 'pending':return card('Waiting for approval',text(learner),'<p>Your request is with the school administrator. Sign-in details will be available after approval.</p>'+act('queue','View requests',true))
 case 'conflict':return card('Username taken','Try another username',note('The account was not created. Your other details are still here.')+gap+act('editStudent','Change username'))
 case 'research':return `<h3>From sunlight to sugar</h3><p>Plants use light energy to turn water and carbon dioxide into sugars inside chloroplasts. ${cite(0)}</p><p>As water splits during the light reactions, oxygen is released. ${cite(1)}</p>${line('sources','globe','2 sources','OpenStax · Biology 2e')}`+follow(['explain','Explain in simpler words'],['sources','Review the sources'])
 case 'simple':return para('Leaves use sunlight to make food from air and water. They also release oxygen.')+citations()
 case 'noSource':return card('No verified sources','Narrow the search','<p>I couldn’t verify that claim. Add a topic or a source you trust.</p>'+act('webEdit','Change search'))
 case 'table':return para('Here are the two tests side by side. Tap a score heading to sort.')+grid()+follow(admin?['showChart','Show class averages']:['tool:remediate','Plan a revision lesson','book'],['decline','Which scores dropped?','trend'])
 case 'decline':return para('These students scored lower on the second test.')+note(rows.filter(r=>r[2]<r[1]).map(([n,a,b])=>n+' &nbsp; '+a+' → '+b+'%').join('<br>'))
 case 'scan':return para('I found two questions. Check the blurred option before importing.')+card('From page 1','2 questions',line('inspect:0','doc',text(qs[0]),'4 choices · Check key')+line('inspect:1','alert',text(qs[1]),unclear?'Choice D corrected':'Choice D unreadable')+gap+act('inspect:1','Review extraction'),'1 page')
 case 'imported':return card('Added to draft','Cell biology','<p>2 questions added. Your original worksheet is unchanged.</p>'+act('questions','Check questions'))
 case 'ready':return para('The draft has one question to check.')+card('Question 2','Missing answer key','<p>Choose a correct option before publishing.</p>'+act('inspect:1','Check question'))
 case 'approval':return card('1 request','Student registration','<p>Amara Obi · SS 3 · Submitted by Chidi Eze</p>'+pair('defer','Keep pending','approve','Review'))
 case 'support':return card('Live now','SS 3 · Biology','<p>32 connected · 2 offline · 12 min left</p>'+act('connections','View connections'))
 case 'brief':case 'school':return para('Here’s what needs attention today.')+line('tool:support','activity','2 students offline','Biology · In progress')+line(admin?'tool:approval':'tool:ready','doc',admin?'1 pending request':'1 draft to check')
 case 'remediate':return para('Try a 15-minute recap on photosynthesis.')+steps(['3 min · Recall the inputs','7 min · Label a chloroplast together','5 min · Explain where oxygen comes from'])+yesNo('Would you like a marking guide?')
 case 'clarifyGuide':return para('What should I change in the marking guide?')+act('change','Edit the request',true)
 case 'guide':return para('Award one mark each for naming water, carbon dioxide and light, and one for explaining the release of oxygen.')
 case 'learn':return para('I’ll use a table for this comparison.')+card('Suggested preference','Use tables for results?','<p>You’ve asked for tables in several chats. Save this for future comparisons?</p>'+pair('skipLearn','No thanks','acceptLearn','Remember')+btn('why','Why this suggestion?'))
 case 'remembered':return para('I’ll use short tables for results in future chats.')+line('memory','brain','Manage memory')
 case 'no':return para('Okay, I’ll leave it there.')
 case 'stopped':return note('Stopped before completion.')+pill('retryTurn','Try again')
 case 'offline':return card('Connection lost','Message unsent','<p>Your draft is still here.</p>'+act('retryTurn','Reconnect & retry'))
 case 'error':return card('Couldn’t finish','No changes made','<p>Try again or edit the request.</p>'+pair('editTurn','Edit','retryTurn','Try again'))
 case 'uncertain':return card('Checking status','Waiting for confirmation','<p>The connection dropped after registration. Check the request before trying again.</p>'+act('reconcile','Check status'))
 case 'restricted':return para('This account can’t create regular papers. You can review school activity or work on Common Entrance.')+follow(['tool:ce','Review Common Entrance','grad'])
 default:if(tool(k)&&catalogue.find(t=>t.id===k))return examplePlan(catalogue.find(t=>t.id===k));return para('What would you like to work on?')+follow(['tool:table','Review class results','chart'],admin?['tool:approval','Review registrations','users']:['tool:draft','Prepare a paper','doc'])
 }
}
function append(q,k,animate=false,stage=0){
 const i=turns.length,el=document.createElement('article')
 if(!i)scrollPane.replaceChildren()
 else scrollPane.lastElementChild.querySelectorAll('.reply input,.reply button:not(.response button,.source,.cite,.gridbox button)').forEach(b=>{b.disabled=true;b.removeAttribute('id')})
 turns.push({q,k});active=k
 el.className='turn';el.dataset.i=i
 el.innerHTML=`<button class="bubble ${animate?'in':''}" dir="auto" data-do="message:${i}" style="--fly:${scrollPane.clientHeight*.65}px">${text(q)}</button><div class="reply"></div>`
 scrollPane.append(el);renderReply(el,k,stage)
 scrollPane.scrollTop=el.offsetTop-4
}
function renderReply(el,k,stage=0){
 const r=el.querySelector('.reply'),i=+el.dataset.i,loading=k.startsWith('work-')
 active=k;turns[i].k=k
 r.innerHTML=loading?work(k.slice(5),stage):`<div class="by">${flower} Copilot</div>${answer(k)}<div class="response">${ic('copy:'+i,'copy','Copy reply','',17)+ic('speak:'+i,'live','Read aloud','',17)+ic('feedback:'+i,'more','More actions','',19)}</div>`
 if(loading){const path=paths[k.slice(5)]||paths.general;cloud(r.querySelector('canvas'),path[stage][0],true)}
}
function send(q,k,save=false){
 if(busy)return
 if(files.some(f=>f.state!=='Ready'))return toast('Wait for all files or remove unavailable items')
 if(admin&&['draft','ready','parallel','scan','remediate','imported'].includes(k))k='restricted'
 if(k==='ce'){if(!admin)k='general';else subject='Common Entrance'}
 closePanel(true);busy=true;topic=k;lastAction=k
 const path=save?paths.saving:paths[k]||paths.general,kind=save?'saving':k
 if(files.length)q=files.map(f=>f.name).join(' · ')+'\n'+q
 if(replyQuote)q='“'+replyQuote.slice(0,55)+'”\n'+q
 files.forEach(f=>{if(f.url)URL.revokeObjectURL(f.url)});files=[];draft='';replyQuote='';web=false;composer()
 append(q,'work-'+kind,true);turns.at(-1).intent=k
 const el=scrollPane.lastElementChild
 let pos=0
 function advance(){
  if(!el.isConnected)return
  if(++pos>=path.length){
   busy=false;renderReply(el,k);sendState();return
  }
  const r=el.querySelector('.reply')
  r.querySelector('canvas').morph(path[pos][0])
  r.querySelector('.work div').innerHTML=`<h4>${path[pos][1]}</h4><small>${kind==='research'?'Web search':'Copilot'} · ${pos+1} of ${path.length}</small>`
  r.querySelector('#tasks').innerHTML=steps(path.map(x=>x[1]),pos)+(k==='research'?citations():'')
  timer=setTimeout(advance,1200)
 }
 timer=setTimeout(advance,1050)
}
