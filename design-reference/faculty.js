let enrolPolicy='Direct'
const tracks=['General','Science','Arts','Commercial'],pupilInfo=new Map(),activityLog=[]
let classroom='SS 3',directoryFilter='All',paperClass='All classes',catalogMode=false,monitorFilter=0
const gv=(text)=>`<span class="fine">${text}</span>`
const hintLine=(text)=>`<p class="hint explainer">${text}</p>`
const facultyRow=(a,t,d,ic='chevron-right')=>btn(a,`<div class="grow"><b>${t}</b><small>${d}</small></div>${icon(ic,17)}`,'facultyRow')
const duo=(a,b)=>`<div class="pair">${a}${b}</div>`
const deck=(s)=>`<div class="deck">${s}</div>`
const chip=(a,label,active)=>btn(a,label,'pill '+(active?'chosen':''),'','aria-pressed="'+!!active+'"')
const trackOf=n=>pupilInfo.get(n)?.track||(n===profiles[0][0]?'Science':'General')
const rosterOf=cls=>pupils.filter(n=>(assignments[n]||'SS 3')===cls)
const listing=p=>p.original||p.qs
const liveCount=()=>running().length+[...neighbours.values()].reduce((n,s)=>n+s.rows.length,0)+(liveSession.closed?0:1)
function folio(){
 return `<div class="folio" aria-hidden="true">${[0,1,2].map(i=>`<div class="leaf" style="--k:${i}"><div></div>${[1,2,3,4].map(j=>'<i></i>').join('')}</div>`).join('')}</div>`
}
function paperTile(p){
 return btn('paper:'+papers.indexOf(p),`<span class="slab">${icon(p.jamb?'layers':'doc',20)}</span><span class="grow"><b>${txt(p.name)}</b><small>${txt(p.cls)} · ${quantity(listing(p).length,'question')} · ${p.mins} min</small></span><span class="paperState ${p.live?'onlineState':''}">${p.live?'Live':p.ended?'Stopped':'Draft'}</span>`,'paperTile')
}
function facultyHome(){
 const drafts=papers.filter(p=>!p.live&&!p.ended)
 return `<div class="hero teachHero">${folio()}<div class="micro">${term}</div><h2>Set an <i>exam.</i></h2>${primary('sheet:create','Create exam','plus','compact')}</div>`+
 stats([activePapers().length,'Live exams','nav:papers'],[pupils.length,'Students','nav:classes'],[results.length,'Results','go:reports'])+
 btn('go:live',`<span class="pulseDot">${icon('activity',22)}</span><span class="grow"><b>Live support</b><small>${paused?'All sessions paused':quantity(liveCount(),'active session')}</small></span>${icon('arrow-up-right',18)}`,'monitorLink')+
 subtitle('Recent papers','nav:papers')+papers.slice().reverse().slice(0,3).map(paperTile).join('')+
 subtitle('Shortcuts')+duo(second('go:import','Import','upload'),second('go:analytics','Analytics','chart'))
}
function listPapers(){
 const set=papers.filter(p=>paperClass==='All classes'||p.cls===paperClass).filter(p=>!selectedTab||(selectedTab===1?p.live:!p.live)).reverse()
 return root('Papers',tabs('tab',['All papers','Live','Inactive'],selectedTab)+`<div class="libraryBar">${btn('filterClasses',txt(paperClass)+icon('chevron-down',14),'link')}${circ('layout',catalogMode?'doc':'grid','Change view','tiny')}${circ('paperSearch','search','Find an exam','tiny')}</div>
 <div class="${catalogMode?'paperGrid':'paperList'}">${set.map(paperTile).join('')||note('No papers match this view.')}</div>`+subtitle('Exam tools')+deck(cell('go:import','upload','Import questions')+cell('go:jamb','layers','JAMB CBT builder')+cell('go:entrance','grad','Common Entrance')+cell('go:reports','chart','Results & grades')),circ('sheet:create','plus','Create exam','solid'),term)
}
function createMenu(){
 sheet('create','Create an exam',`<div class="methodGrid">${[['go:create','edit','Blank paper','Set your own questions'],['planWizard','activity','Copilot','Plan a paper together'],['go:import','upload','Import','File or pasted text'],['go:jamb','layers','JAMB CBT','Mock or practice']].map(([a,ic,t,d])=>btn(a,icon(ic,23)+'<b>'+t+'</b><small>'+d+'</small>')).join('')}</div>`+cell('go:entrance','grad','Common Entrance'))
}
function facultyView(){
 
 if(!teacher())return
 const p=exam()
 switch(page){
 case 'papers':return listPapers()
 case 'create':case 'paperSettings':return examSettings(page==='create'?null:p)
 case 'paper':return desk(p)
 case 'organise':return arrange(p)
 case 'compose':return writeQuestion(p)
 case 'preview':return paperPreview(p)
 case 'bank':return bankScreen()
 case 'import':return importScreen()
 case 'jamb':return jambStudio()
 case 'classes':return classScreen()
 case 'addPerson':return registerPupil()
 case 'person':return learnerCard()
 case 'progression':return promoteScreen()
 case 'live':return support()
 case 'reports':return ledger()
 case 'analytics':return insight()
 case 'profile':return staffProfile()
 case 'planEdit':return configurePlan()
 }
}
function facultyMotion(style){
 if(!teacher())return
 document.querySelectorAll(".weave").forEach(weave)
 if(page==='compose')mountFields(app)
 if(style==='still')return
 const nodes=document.querySelectorAll('.paperTile,.deck,.planPanel,.monitorLink,.questionItem,.examPart,.methodGrid button,.liveStudent,.facultyRow,.courseHeader')
 ;[...nodes].slice(0,11).forEach((el,j)=>motion(el,[{transform:'translateY(17px) scale(.98)',opacity:0},{transform:'none',opacity:1}],430,40+36*j))
}
function staffProfile(){
 const [n,c,u]=profiles[1]
 return root('Profile',`<div class="teacherId">${btn('go:editMe',avatar(n),'','Edit profile')}<div class="grow"><h3>${txt(n)}</h3><small>@${u}</small><small>${txt(c)}</small></div>${circ('go:editMe','edit','Edit profile')}</div>`+
 subtitle('Teaching')+deck(cell('go:live','activity','Live support','',tag(liveCount()))+cell('go:reports','trophy','Results & grades')+cell('go:analytics','chart','Class analytics')+cell('go:progression','trend','Student progression')+cell('go:workspace','layers','School tools'))+
 subtitle('Account')+deck(cell('go:memory','book','Copilot memory')+cell('go:password','lock','Password')+toggle('theme','Dark appearance','',theme)+cell('go:system','wifi','Connection & updates'))+gap+second('logout','Sign out','logout'))
}
function classScreen(){
 return root('Classes',`<div class="scrollPills">${classes.map((c,j)=>chip('classroom:'+j,c,c===classroom)).join('')}</div>
 <div class="courseHeader"><div class="micro">${classroom==='SS 3'?'Form class':'Teaching class'}</div><h2>${classroom}</h2>${quantity(rosterOf(classroom).length,'student')} · ${quantity(papers.filter(p=>p.cls===classroom).length,'paper')}${signature(classroom)}</div>`+
 duo(second('go:analytics','Analytics','chart'),second('go:progression','Progression','trend'))+
 subtitle('Students','pupilTrack',directoryFilter+' ⌄')+`<div class="field">${icon('search',18)}<input type="search" aria-label="Search students" id="pupilFind" placeholder="Find a student"></div><div id="pupilRoster">${pupilRows('')}</div>${pending.filter(n=>pupilInfo.has(n)&&assignments[n]===classroom).map(n=>cell('',pupilAvatar(n),txt(n),'Awaiting approval')).join('')}`,policies[2]?circ('addPerson','plus','Add student','solid'):undefined,txt(schoolName))
}
function pupilRows(query){
 return rosterOf(classroom).filter(n=>(directoryFilter==='All'||trackOf(n)===directoryFilter)&&n.toLowerCase().includes(query.toLowerCase())).map(n=>cell('person:'+encodeURIComponent(n),pupilAvatar(n),txt(n),txt(trackOf(n)))).join('')||note('No matching students in this class.')
}
function pupilAvatar(n){const src=pupilInfo.get(n)?.photo;return src?`<img class="avatar" src="${src}" alt="">`:avatar(n)}
let pupilPhoto=''
function registerPupil(){
 return sub('Add student',`<div class="registerPhoto">${btn('studentPhoto',icon('upload',27),'avatar','Add portrait')}<input type="file" id="portrait" accept="image/jpeg,image/png,image/webp" hidden style="display:none"><small>Student photo · Optional</small></div>`+field('Full name','name','','Student name')+field('Username','username','','e.g. ade.ola','text','autocapitalize="none"')+field('Temporary password','tempPw','','At least 4 characters','password')+duo(select('Class','class',classes,classroom),select('Track','track',tracks))+field('Email · Optional','studentMail','','name@example.com','email')+hintLine(enrolPolicy==='Direct'?'This student will be added to the class roster.':'Your school administrator must approve this registration.'),primary('savePerson','Register student','plus'))
}
function learnerCard(){
 const n=profileName,info=pupilInfo.get(n),cls=assignments[n]||'SS 3'
 return sub('Student profile',`<div class="teacherId">${pupilAvatar(n)}<div><h3>${txt(n)}</h3><small>${cls} · ${txt(trackOf(n))}</small></div></div>`+(info?cell('','user','@'+txt(info.user),txt(info.email||'No email on file')):'')+subtitle('Exam results')+(n===pupils[0]?results.map(r=>resultCell(r,'report')).join(''):note('No exam attempts recorded.'))+gap+second('progressOne','Class progression','trend'))
}
let oneStudent=''
function promoteScreen(){
 const roster=rosterOf(classroom)
 return sub('Progression',title('Move students',txt(classroom+' · '+term))+select('Action','progressType',['Promote','Retain','Graduate'])+select('Destination','dest',classes,classes[Math.max(0,classes.indexOf(classroom)-1)])+field('Next session','sessionYear','2027/28')+subtitle('Class list','allStudents','Select all')+(roster.map(n=>check(txt(n),'move'+pupils.indexOf(n),n===oneStudent)).join('')||note('This class is empty.')),primary('reviewMoves','Review changes'))
}
function ledger(){
 const rows=results.filter(v=>!selectedTab||v.open===(selectedTab===1))
 return sub('Results & grades',title('Score ledger',txt(profiles[0][0])+' · SS 3')+tabs('tab',['All','Released','Pending'],selectedTab)+gap+(rows.map(r=>resultCell(r,'report')).join('')||note('No results in this view.'))+subtitle('Attempts')+running().map(p=>cell('go:live','clock',txt(p.name),count(p)+' answered')).join('')+(running().length?'':hintLine('No open attempts for this student.')),second('csvLedger','Export CSV','download')+second('printLedger','Print','print'))
}
function downloadFile(n,content,type='text/plain'){
 const el=document.createElement('a');el.href=URL.createObjectURL(new Blob([content],{type}));el.download=n;el.click();setTimeout(()=>URL.revokeObjectURL(el.href),1300)
}
function csvField(v){let s=String(v);if(/^[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}
function printable(heading,body){
 const target=document.createElement('article');target.id='printCopy';target.innerHTML='<h1>'+txt(heading)+'</h1><p>'+txt(schoolName)+' · '+term+'</p>'+body;document.body.appendChild(target);window.print();target.remove()
}
function insight(){
 const scores=classroom==='SS 3'?results:[], papersHere=papers.filter(p=>p.cls===classroom)
 return sub('Class analytics',title(classroom,term)+stats([rosterOf(classroom).length,'Students'],[papersHere.length,'Papers'],[scores.length,'Attempts'])+(scores.length?deck(subtitle('Scores')+chart(scores.slice(0,6).map(percent),scores.slice(0,6).map(r=>txt(r.name.slice(0,4))))+hintLine(txt(pupils[0])+' · Latest submissions')):'')+subtitle('Exam breakdown')+(papersHere.map(p=>cell('examStats:'+papers.indexOf(p),'chart',txt(p.name),quantity(listing(p).length,'question'))).join('')||note('No papers yet.'))+subtitle('Student performance')+pupilRows(''))
}
function analyzeExam(p){
 const exams=results.filter(r=>r.name===p.name),r=exams[0]
 sheet('analysis',txt(p.name),r?stats([percent(r)+'%','Score'],[grade({...r,open:true}),'Grade'],[timeText(r.elapsed||0),'Time'])+(r.qs?subtitle('Section accuracy')+groups(r).map(g=>cell('','layers',txt(g.name),g.ids.filter(j=>r.ans[j]===r.qs[j].k).length+' / '+g.ids.length)).join('')+subtitle('Questions to revisit')+(r.qs.map((v,j)=>r.ans[j]===v.k?'':cell('','doc',txt(v.t),'Correct · '+txt(v.o[v.k]))).join('')||note('All answers correct.')):'')+cell('report:'+results.indexOf(r),avatar(pupils[0]),txt(pupils[0]),'View script'):note('No submissions yet.'))
}
function support(){
 const open=[...running(),...(liveSession.closed?[]:[liveSession])],visible=r=>!monitorFilter||(monitorFilter===1?(r.paused||paused):monitorFilter===2?r.request:r.offline)
 const rows=open.filter(visible).map(r=>{
 const fixture=r===liveSession,n=fixture?'David John':pupils[0]
 return cell('session:'+(fixture?'active':papers.indexOf(r)),avatar(n),txt(n),txt(r.name)+' · '+(fixture?3:count(r))+' answered',tag(r.request?'Resume?':r.offline?'Offline':r.paused||paused?'Paused':'Live'))
 }).join('')
 return sub('Live support',`<div class="monitorHero"><span class="status">${paused?'Sessions paused':'Monitoring'}</span><h2>${quantity(liveCount(),'active session')}</h2><small>${open.filter(r=>r.paused||paused).length} paused · ${open.filter(r=>r.request).length} resume requests</small>${primary('pauseAll',paused?'Resume all':'Pause all',paused?'play':'pause','compact')}</div>
 <div class="scrollPills">${['All','Paused','Requests','Offline'].map((t,j)=>chip('monitor:'+j,t,j===monitorFilter)).join('')}</div>`+(otherSittings(visible)+rows||note('No matching sessions.'))+subtitle('Recent submissions')+results.slice(0,3).map(r=>resultCell(r,'report')).join('')+gap+second('forceAll','Force submit all','stop'),'',circ('refreshLive','refresh','Refresh'))
}
let controlTarget
function remoteControls(r){controlSheet(r,true);return true}
function controlSheet(r,remote=false){
 controlTarget={r,remote}
 const n=r===liveSession?'David John':pupils[0],left=remote?r.seconds:remaining(r)
 sheet('controls',txt(n),hintLine(txt(r.name)+' · '+timeText(left)+' remaining')+gap+primary('toggleAttempt',r.request?'Approve resume':r.paused?'Resume student':'Pause student',r.paused?'play':'pause')+
 subtitle('Adjust time')+`<div class="row">${[-5,5,10].map(m=>chip('minutes:'+m,(m>0?'+':'')+m+' min')).join('')}</div>`+
 field('Custom minutes','minsChange','1','','number','min="1" max="120"')+gap+duo(second('adjust:-1','Subtract','minus'),second('adjust:1','Add','plus'))+
 cell('resetWarnings','undo','Reset warnings',quantity(r.warnings||0,'warning'))+cell('forceOne','stop','Force submit'))
}
function controlRun(cmd,value){
 const {r,remote}=controlTarget
 if(remote)sendControl(cmd,value,r.uid)
 else if(cmd==='pause'){r.paused=value;r.request=false;setPause(r,value||paused)}
 else if(cmd==='add'){grantTime(r,value);if(remaining(r)<=0)forceAttempt(r)}
 else if(cmd==='reset')r.warnings=0
 else forceAttempt(r)
 close();repaint();toast(cmd==='add'?'Time updated':cmd==='force'?'Submitted':cmd==='reset'?'Warnings reset':value?'Student paused':'Student resumed')
}
function forceAttempt(r){
 if(r===liveSession){r.closed=true;return}
 r.paused=false;setPause(r,false);finish(r,false,true)
}
let moves=[]
function facultyAction(k,x,i,el){
 switch(k){
 case 'nav':if(x==='papers'){paperClass='All classes'}return false
 case 'go':
 if(x==='progression')oneStudent=''
 if(x==='live'){monitorFilter=0;roomWire?.postMessage({type:'ask'})}
 if(x==='create'||x==='import')resetBuilder()
 return false
 case 'sheet':if(x!=='create')return false;createMenu();break
 case 'filterClasses':sheet('filter','Filter by class',['All classes',...classes].map((v,j)=>cell('filterBy:'+j,'grad',v,'',v===paperClass?icon('check'):icon('chevron-right'))).join(''));break
 case 'filterBy':paperClass=['All classes',...classes][i];close();render();break
 case 'layout':catalogMode=!catalogMode;repaint();break
 case 'paperSearch':sheet('findPaper','Find a paper',field('Title or class','paperFind','','Search','search')+'<div id="paperMatches">'+papers.map(paperTile).join('')+'</div>');$('#paperFind').focus();break
 case 'classroom':classroom=classes[i];directoryFilter='All';render('tab');break
 case 'pupilTrack':sheet('filter','Academic track',['All',...tracks].map((v,j)=>cell('trackBy:'+j,'grad',v)).join(''));break
 case 'trackBy':directoryFilter=['All',...tracks][i];close();repaint();break
 case 'addPerson':pupilPhoto='';kind=0;go('addPerson');break
 case 'studentPhoto':$('#portrait').click();break
 case 'savePerson':{
 const n=val('name'),user=val('username').toLowerCase()
 if(!policies[2]){toast('Student registration is disabled.');break}
 if(!n||!user||val('tempPw').length<4||!$('#studentMail').checkValidity()){toast('Check the required fields and email.');break}
 if(pupils.includes(n)||pending.includes(n)||profiles.some(v=>v[2]===user)||[...pupilInfo.values()].some(v=>v.user===user)){toast('That name or username is already in use.');break}
 (enrolPolicy==='Direct'?pupils:pending).push(n);assignments[n]=classroom=val('class');directoryFilter='All'
 pupilInfo.set(n,{user,email:val('studentMail'),track:val('track'),photo:pupilPhoto})
 change('Student registered · '+n);back();toast(enrolPolicy==='Direct'?'Student registered':'Sent for approval');break}
 case 'progressOne':oneStudent=profileName;classroom=assignments[oneStudent]||'SS 3';go('progression');break
 case 'allStudents':document.querySelectorAll('[id^=move]').forEach(el=>el.checked=true);break
 case 'reviewMoves':{
 moves=pupils.filter((_,j)=>saveField('move'+j))
 if(!moves.length||!val('sessionYear')){toast('Select students and enter the session.');break}
 const next=val('progressType')==='Retain'?classroom:val('progressType')==='Graduate'?'Graduated':val('dest')
 sheet('moving',val('progressType')+' students?',note(txt(moves.join(', ')),txt(next+' · '+val('sessionYear')))+primary('applyMoves','Confirm progression'));break}
 case 'applyMoves':{
 const next=val('progressType')==='Retain'?classroom:val('progressType')==='Graduate'?'Graduated':val('dest')
 moves.forEach(n=>assignments[n]=next);change('Progression · '+val('sessionYear'));close();go('classes','','root');toast('Class list updated');break}
 case 'examStats':analyzeExam(papers[i]);break
 case 'csvLedger':downloadFile('scores.csv',['Student,Subject,Score,Total,Released',...results.map(r=>[pupils[0],r.name,r.score,r.total,r.open].map(csvField).join(','))].join('\n'),'text/csv');break
 case 'printLedger':printable('Results · '+pupils[0],results.map(r=>'<p>'+txt(r.name)+' · '+r.score+' / '+r.total+'</p>').join(''));break
 case 'review':{const r=results[resultIdx],v=r.qs[i];sheet('review','Question '+(i+1),inspect(v)+note(rich(v.o[r.ans[i]]||'No answer'),'Student answer'));break}
 case 'session':controlSheet(x==='active'?liveSession:papers[i]);break
 case 'monitor':monitorFilter=i;repaint();break
 case 'refreshLive':roomWire?.postMessage({type:'ask'});repaint();toast('Sessions refreshed');break
 case 'toggleAttempt':controlRun('pause',!controlTarget.r.paused);break
 case 'minutes':case 'adjust':{
 const m=k==='minutes'?i:i*Number(val('minsChange'))
 if(!Number.isInteger(m)||!m||Math.abs(m)>120||k==='adjust'&&Number(val('minsChange'))<1){toast('Use 1–120 whole minutes.');break}
 const {remote,r}=controlTarget
 if((remote?r.seconds:remaining(r))+m*60<=0){toast('Use force submit to end this sitting.');break}
 controlRun('add',m*60);break}
 case 'resetWarnings':controlRun('reset');break
 case 'forceOne':case 'forceAll':sheet('force','Submit '+(k==='forceOne'?'this paper?':'all papers?'),note('Students will stop writing. Current answers will be graded. This cannot be undone.')+primary('forceNow:'+(k==='forceAll'?1:0),'Force submit','stop')+gap+second('close','Cancel'));break
 case 'forceNow':if(i){paused=false;sendControl('forceAll',false);running().forEach(forceAttempt);liveSession.closed=true;close();repaint();toast('All papers submitted')}else controlRun('force');break
 default:return false
 }
 return true
}
document.addEventListener('input',({target:t})=>{
 if(t.id==='pupilFind')$('#pupilRoster').innerHTML=pupilRows(t.value)
 if(t.id==='paperFind')$('#paperMatches').innerHTML=papers.filter(p=>(p.name+p.cls).toLowerCase().includes(t.value.toLowerCase())).map(paperTile).join('')||note('No matching papers.')
 if(t.id==='progressType')$('#dest').disabled=t.value!=='Promote'
})
document.addEventListener('change',({target:t})=>{
 if(t.id==='portrait'&&t.files[0]){
 const f=t.files[0];if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>6e6)return toast('Choose a photo under 6 MB.')
 pupilPhoto=URL.createObjectURL(f);$('.registerPhoto button').innerHTML='<img class="avatar" src="'+pupilPhoto+'" alt="Portrait">'
 }
})
