const val=id=>$('#'+id)?.value?.trim()||''
function saveField(id){return $('#'+id)?.checked}
function changeTab(i){
 const prev=selectedTab;selectedTab=i
 if($('.tabs')){
  const target=$('.tabs');target.style.setProperty('--idx',i)
  target.querySelectorAll('button').forEach((el,j)=>{el.classList.toggle('on',j===i);el.setAttribute('aria-pressed',i===j)})
 }
 const y=$('.scroll')?.scrollTop||0
 const content=principalView()??facultyView()??designView()??common()??(student()?studentScreen():staffScreen())
 const t=document.createElement('template');t.innerHTML=content
 let panel=t.content.querySelector('.scroll')
 if($('.tabs')&&panel.querySelector('.tabs'))panel.querySelector('.tabs').replaceWith($('.tabs'))
 $('.scroll').replaceWith(panel);panel.scrollTop=y;afterPage('filter')
}
function dialog(k){
 if(commonSheet(k))return
 if(student())return studentSheet(k)
 const p=exam(),r=results[resultIdx]||{}
 const choices={
 create:['Create paper',cell('go:create','file-plus','Blank paper','Write your own questions')+cell('go:import','upload','Import a paper','Try CSV, JSON or a document')+cell('go:jamb','layers','JAMB CBT','Build a UTME practice paper')+cell('go:entrance','grad','Common Entrance','Manage admissions')],
 library:['Question bank',biology.map((v,i)=>cell('fromBank:'+i,'',txt(v.t),'Biology · Multiple choice',icon('plus',17))).join('')],
 stop:['Stop this exam?',note('The paper will move back to drafts. Finish any active sitting first.')+primary('stop','Stop paper','stop')],
 deleteQ:['Remove question?',note('This removes the selected question from your draft.')+primary('deleteQ','Remove','trash')],
 release:[r.open?'Hide this score?':'Release this score?',note((r.open?'Hide the result for ':'Share this result with ')+txt(profiles[0][0])+'. The transcript updates immediately.')+primary('release','Confirm','check')],
 sync:['Confirm desktop import?',note('Make sure a safety copy is available on your school computer before importing '+syncLog.length+' changes.')+primary('sync','Confirm import','check')],
 backup:['School backup',note('A backup contains the school database, including school accounts and papers. The owner manages backups on the school computer.','Backup details')+primary('close','Done','check')]
 }
 if(choices[k])sheet(k,...choices[k])
}
function busy(label,done){
 if(loading)return
 const el=$('.primary');if(el){el.textContent=label;el.disabled=true}
 loading=true;setTimeout(()=>{loading=false;done()},reduce.matches?20:520)
}
function setPause(p,on){
 if(on&&!p.since)p.since=Date.now()
 if(!on&&p.since){p.end+=Date.now()-p.since;p.since=null}
}
function openSession(x){
 session=x==='active'?liveSession:papers[Number(x)]
 sheet('session',x==='active'?'David John':txt(profiles[0][0]),note(txt(session.name)+' · '+(session.paused||paused?'Paused':timeText(remaining(session))+' remaining'))+primary('toggleSession',session.paused?'Resume student':'Pause student',session.paused?'play':'pause')+gap+second('extend','Add 5 minutes','clock'))
}
function shiftQuestion(i){
 if(!exam().qs[i]||!$('.sitting .scroll'))return
 const backwards=i<qi
 close();reader=0;exam().idx=qi=i
 const body=$('.sitting .scroll')
 const next=document.createElement('template');next.innerHTML=sitting(exam())
 const panel=next.content.querySelector('.scroll')
 const first=$('.subjects .on')?.getBoundingClientRect()
 body.replaceWith(panel)
 studentMotion('still')
 const active=$('.subjects .on')
 if(first&&active){
 const last=active.getBoundingClientRect()
 if(first.left!==last.left)motion(active,[{transform:'translateX('+(first.left-last.left)+'px)'},{transform:'none'}],340)
 }
 $('.examDock').replaceWith(next.content.querySelector('.examDock'))
 panel.querySelectorAll('.stem,.refbox,.option,.saveLine').forEach((el,j)=>motion(el,[{opacity:0,transform:'translateX('+(backwards?-20:20)+'px)'},{opacity:1,transform:'none'}],340,j*35))
}
function act(cmd,el){
 if((loading||$('#connection'))&&cmd!=='restore')return
 const [a,x]=cmd.split(':'),i=Number(x),p=exam(),r=results[resultIdx]||{}
 if(tourAction(a)||personalAction(a,x))return
 if(directAction(a,x,i,el))return
 if(conversationAction(a,x,i,el))return
 if(teacher()&&(facultyAction(a,x,i,el)||builderAction(a,x,i,el)||mathAction(a,x,i,el)||mentorAction(a,x,i,el)||importAction(a,x,i,el)))return
 if(studentAction(a,x,i,el)||remoteAction(a,x))return
 if(designAction(a,x,i,el)||workAction(a,x,i,el)||assistantAction(a,x,i,el))return
 if(studioAction(a,x,i,el))return
 switch(a){
 case 'cycle':cyclePaper(1);break
 case 'back':back();break
 case 'go':if(x==='school'&&page==='login'){if(stack.length)back();else go('school','','root');break}if(x==='copilot'){go('copilot','','root');break}if(x==='preview')previewQ=0;if(x==='import')chosenImport=null;if(x==='settings')policyDraft=[...policies];go(x);break
 case 'nav':go(x,'','root');break
 case 'sheet':dialog(x);break
 case 'close':dismiss();break
 case 'theme':changeTheme();break
 case 'slide':moveChapter(i);break
 case 'advance':moveChapter(slide+1);break
 case 'reveal':{const input=$('#pwd'),show=input.type==='password';input.type=show?'text':'password';el.innerHTML=icon(show?'eye-off':'eye');el.setAttribute('aria-label',show?'Hide password':'Show password');break}
 case 'register':if(val('registerPw').length<8)return toast('Enter at least 8 characters for your password.');if(!val('name')||!val('username'))return toast('Enter a name and username.');pending.unshift(val('name'));assignments[val('name')]=val('class');change('Registration submitted');go('pending','','root');break
 case 'tab':changeTab(i);break
 case 'brief':current=i;go('brief');break
 case 'start':startExam();break
 case 'answer':p.ans[qi]=i;recordChoice();motion($('.option.on'),[{transform:'scale(.97)'},{transform:'scale(1)'}],240);break
 case 'reader':reader=i;repaint();motion($('.reader'),[{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}]);break
 case 'zoom':magnify=i?Math.min(3,Math.max(.75,magnify+.25*i)):1;$('#zoom').style.fontSize=magnify+'em';if($('#zoom img'))$('#zoom').style.width=magnify*100+'%';$('[data-a="zoom:0"]').textContent=Math.round(magnify*100)+'%';break
 case 'key':pressKey(x);break
 case 'flag':p.flags[qi]=!p.flags[qi];{
 const flag=$('[data-a=flag]');flag.innerHTML=icon('flag',16)+(p.flags[qi]?'Flagged':'Flag');flag.classList.toggle('on',p.flags[qi]);flag.setAttribute('aria-pressed',p.flags[qi])}motion($('[data-a=flag]'),[{transform:'scale(.82)'},{transform:'scale(1)'}],260);break
 case 'jump':shiftQuestion(i);break
 case 'prev':shiftQuestion(qi-1);break
 case 'next':shiftQuestion(qi+1);break
 case 'submit':finish(p);break
 case 'score':resultIdx=i;go('score');break
 case 'review':{
 const v=r.qs[i];sheet('review','Question '+(i+1),`<h4>${txt(v.t)}</h4>`+note(txt(v.o[r.ans[i]]||'No answer'),'Student answer')+note(txt(v.o[v.k]),'Correct answer')+(v.why?note(txt(v.why),'Explanation'):'')+primary('close','Done','check'));break}
 case 'paper':current=i;go('paper');break
 case 'previewQ':previewQ=i;go('preview');break
 case 'nextPreview':previewQ++;render();break
 case 'prevPreview':previewQ--;render('back');break
 case 'create':case 'saveSettings':{
 const mins=Number(val('mins'))
 if(!val('name')||mins<1||mins>240||!Number.isInteger(mins))return toast('Add a title and 1–240 whole minutes.')
 const data={name:val('name'),mins,cls:val('class'),calc:saveField('calc'),release:a==='create'?$('#release').selectedIndex===1:saveField('release')}
 if(a==='create'){freshPaper({...paper(data.name,[],mins,'doc',false),...data,subject:val('subject')})}
 else{Object.assign(p,data);change('Paper settings saved');back();toast('Settings saved')}
 break}
 case 'importFile':chosenImport=i;render('still');break
 case 'importDraft':if(chosenImport===null)return toast('Choose a file first.');freshPaper(paper(['Biology review','Maths review','Cell biology'][chosenImport],[...importQs()],20,'doc',false));break
 case 'createJamb':{
 if(!val('name'))return toast('Give the paper a name.')
 const qs=selectedTab?[jambQs[$(selectedTab===1?'#subject':'#topic').selectedIndex]]:[...jambQs]
 freshPaper({...paper(val('name'),qs,qs.length*5,'layers',false),jamb:true,release:false});break}
 case 'addQ':case 'editQ':draft=null;editIndex=a==='addQ'?-1:i;go('compose');break
 case 'symbols':sheet('symbols','Insert notation', '<p>Choose a symbol to add to the question.</p><div class="matrix">'+['²','³','√','π','÷','×','±','≤','≥','≠','θ','∆','→','∞','∑','H₂O','CO₂','O₂','Na⁺','Cl⁻'].map(v=>btn('insert:'+v,v,'square')).join('')+'</div>');break
 case 'insert':{
  const field=$('#question')
  const start=field.selectionStart,end=field.selectionEnd
  close();field.focus();field.setRangeText(x,start,end,'end');break
 }
 case 'correct':document.querySelectorAll('[data-a^="correct:"]').forEach((b,j)=>{b.classList.toggle('on',i===j);b.setAttribute('aria-pressed',i===j)});break
 case 'fromBank':p.qs.push({...biology[i],section:p.jamb?'Biology':''});change('Question added to '+p.name);close();repaint();toast('Question added');break
 case 'deleteQ':p.qs.splice(editIndex,1);change('Question removed');close();back();break
 case 'publish':if(!p.qs.length)return toast('Add at least one question.');p.live=true;p.publishedAt=Date.now();change(p.name+' published');repaint();toast('Available to '+p.cls+' students');break
 case 'stop':if(p.ans&&!p.done)return toast('There is an active sitting.');p.live=false;change(p.name+' stopped');close();repaint();break
 case 'session':openSession(x);break
 case 'toggleSession':session.paused=!session.paused;setPause(session,paused||session.paused);close();repaint();toast(session.paused?'Student paused':paused?'All sessions are still paused':'Student resumed');break
 case 'extend':grantTime(session,300);close();toast('5 minutes added');break
 case 'pauseAll':paused=!paused;sendControl('all',paused);[liveSession,...running()].forEach(v=>setPause(v,paused||v.paused));change(paused?'All sittings paused':'All sittings resumed');repaint();toast(paused?'All sessions paused':'Sessions resumed');break
 case 'report':resultIdx=i;go('report');break
 case 'release':r.open=!r.open;change(r.name+(r.open?' result released':' result hidden'));close();repaint();toast(r.open?'Score released':'Score hidden');break
 case 'teachers':go('people','','root');changeTab(1);break
 case 'person':profileName=decodeURIComponent(x);go('person');break
 case 'rename':sheet('rename','Edit profile',field('Full name','name',profileName)+gap+primary('saveName','Save','check'));break
 case 'saveName':{
 if(!val('name'))return toast('Enter a name.')
 let list=[pupils,teachers,staff].find(list=>list.includes(profileName));const idx=list.indexOf(profileName)
 if(assignments[profileName])assignments[val('name')]=assignments[profileName]
 profileName=list[idx]=val('name');if(!idx)profiles[[pupils,teachers,staff].indexOf(list)][0]=profileName
 change('Profile updated');close();repaint();break}
 case 'addPerson':kind=selectedTab;go('addPerson');break
 case 'savePerson':{
 if(!val('name')||!val('username'))return toast('Complete the name and username.')
 const list=[pupils,teachers,staff][kind]
 if(list.includes(val('name')))return toast('That name already exists.')
 list.push(val('name'));assignments[val('name')]=val('class');change('Account created for '+val('name'));back();toast('Added successfully');break}
 case 'request':sheet('approve',txt(pending[i]),note('Student registration · '+(assignments[pending[i]]||'SS 3'))+primary('approve:'+i,'Approve student','check')+gap+second('decline:'+i,'Decline','x'));break
 case 'approve':case 'decline':{const name=pending.splice(i,1)[0];if(a==='approve')pupils.push(name);else pupilInfo.delete(name);change(name+(a==='approve'?' approved':' declined'));close();repaint();toast(a==='approve'?'Student approved':'Request declined');break}
 case 'promote':{let n=0;pupils.forEach((v,j)=>{if(saveField('move'+j)){assignments[v]=val('dest');n++}});if(!n)return toast('Select at least one student.');change('Class progression updated');back();toast(n+' student records updated');break}
 case 'access':if(access[i])return pauseDialog(i)
 access[i]=true;repaint();audit.unshift('Access restored');toast('Access enabled');break
 case 'pauseAccess':close();access[i]=false;audit.unshift('Online access paused');repaint();toast('Access paused');break
 case 'policy':policyDraft[i]=!policyDraft[i];el.classList.toggle('on',policyDraft[i]);el.setAttribute('aria-checked',policyDraft[i]);break
 case 'saveSchool':if(!val('name'))return toast('Enter a school name.');schoolName=val('name');grading=val('grading');policies=[...policyDraft];enrolPolicy=val('enrolPolicy');change('School settings updated');back();toast('School settings saved');break
 case 'sync':{
 const count=syncLog.length
 loading=true
 sheet('syncing','Importing on the PC', '<div class="pipeline">'+['Request safety copy','Merge '+count+' changes','Confirm import'].map((label,n)=>cell('','clock',label)).join('')+'</div>'+gap+progress(0))
 $('.sheet .circle').style.visibility='hidden'
 let stage=0
 const tick=setInterval(()=>{
  const tile=$('.pipeline')?.children[stage]
  if(tile)tile.querySelector('.tile').innerHTML=icon('check-circle')
  stage++
  const bar=$('.sheet .progress span');if(bar)bar.style.width=stage*100/3+'%'
  if(stage===3){
   clearInterval(tick);syncLog=[];importDone=true;audit.unshift('Desktop import confirmed')
   setTimeout(()=>{loading=false;close();repaint();toast('Import complete')},reduce.matches?10:550)
  }
 },reduce.matches?10:500)
 break}
 case 'ce':ceOpen=!ceOpen;change('Entrance paper status changed');repaint();break
 case 'applicant':sheet('candidate','Register candidate',field('Candidate name','name')+gap+primary('saveCandidate','Register','plus'));break
 case 'saveCandidate':if(!val('name'))return toast('Enter a candidate name.');ceApplicants.push(val('name'));change('Entrance candidate registered');close();repaint();break
 case 'ceCandidate':sheet('candidate',txt(ceApplicants[i]),note('Primary 6 · '+(ceOpen?'Paper open':'Paper closed'),'Entrance candidate')+primary('close','Done','check'));break
 }
}
function freshPaper(p){
 papers.push(p);current=papers.length-1;change(p.name+' created')
 stack=[['papers','',0,0]];page='paper';selectedTab=0;close();render();toast('Draft saved')
}
document.addEventListener('click',e=>{
 const b=e.target.closest('[data-a]')
 if(b)act(b.dataset.a,b)
 else if(e.target===overlay&&!offline&&!loading)dismiss()
})
document.addEventListener('input',e=>{
 if(e.target.id==='find'){
 const list=selectedTab===0?pupils:selectedTab===1?teachers:staff
 $('#roster').innerHTML=roster(list.filter(n=>n.toLowerCase().includes(e.target.value.toLowerCase())))
 }
})
document.addEventListener('keydown',e=>{
 if(loading||$('#connection'))return
 if(popup==='calc'&&calculatorKeys(e))return
 if(e.key==='Escape'){if(popup&&!offline)dismiss();else if(!popup&&stack.length)back();return}
 if(e.key==='Enter'&&e.target.id==='pwd')act('signin')
 if(e.key==='Enter'&&e.target.id==='username'&&page==='login')$('#pwd').focus()
 if(e.key==='Enter'&&e.target.id==='code')act('lookup')
 if(popup&&e.key==='Tab'){
 const items=[...overlay.querySelectorAll('button,input:not([hidden]),select,textarea:not([hidden]),[contenteditable=true]')],first=items[0],last=items.at(-1)
 if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}
 else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}
 }
 if(popup||e.target.matches('input,textarea,select,[contenteditable]')||e.ctrlKey||e.metaKey||e.altKey)return
 if(page==='intro'&&e.key.startsWith('Arrow')){const n=slide+(e.key==='ArrowRight'?1:-1);if(n>=0&&n<chapters.length)act('slide:'+n)}
 if(page==='sit'){
 if(/^[abcd]$/i.test(e.key))act('answer:'+'abcd'.indexOf(e.key.toLowerCase()))
 if(e.key==='ArrowRight')act('next')
 if(e.key==='ArrowLeft')act('prev')
 }
})
let down
app.addEventListener('pointerdown',e=>{if(page==='intro'&&!e.target.closest('button'))down=[e.clientX,e.clientY]})
app.addEventListener('pointerup',e=>{
 if(!down||page!=='intro')return
 const dx=e.clientX-down[0],dy=e.clientY-down[1];down=null
 if(Math.abs(dx)>44&&Math.abs(dy)<70){let n=slide+(dx<0?1:-1);moveChapter(n)}
})
function fit(){document.documentElement.style.setProperty('--fit',Math.max(.46,(innerHeight-46)/866))}
window.addEventListener('resize',fit);fit();boot();if(!navigator.onLine)disconnected(false)

let dragging
overlay.addEventListener('pointerdown',e=>{
 if(loading||offline||e.target.closest('button')||!e.target.closest('.sheet .head'))return
 const panel=$('.sheet')
 panel.setPointerCapture(e.pointerId)
 dragging={y:e.clientY,panel}
})
overlay.addEventListener('pointermove',e=>{
 if(!dragging)return
 const dy=Math.max(0,e.clientY-dragging.y)
 dragging.panel.style.transform='translateY('+dy+'px)'
})
function releaseDrag(e){
 if(!dragging)return
 const {panel,y}=dragging;dragging=null
 if(e.clientY-y>75&&e.type!=='pointercancel')dismiss()
 else{motion(panel,[{transform:panel.style.transform||'none'},{transform:'none'}],220);panel.style.transform=''}
}
overlay.addEventListener('pointerup',releaseDrag)
overlay.addEventListener('pointercancel',releaseDrag)
