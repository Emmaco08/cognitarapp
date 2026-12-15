// School administration, scoped to this design session.
const schoolRules={notice:'',session:'2026/27',term:'First term',limit:5,strict:'Balanced',immediate:false,motto:'',mail:'',phone:'',address:'',logo:'',provider:'Shared pool',model:'',providerSet:false}
const timeline=audit.map((text,j)=>({text,by:j?teachers[0]:staff[0],role:j?'Teacher':'Admin',when:'Today'}))
function logActivity(text){timeline.unshift({text,by:profiles[role][0],role:roles[role],when:new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})})}
const paperAreas=['create','import','jamb','paperSettings','planEdit','attachView']
const entryAreas=['entryDesk','organise','compose','preview','bank']
const isEntrance=()=>!student()&&!!entryPaper&&(page==='entryDesk'||entryAreas.includes(page)&&stack.some(s=>s[0]==='entryDesk'))
const roleDenied=()=>{toast('Teachers manage regular and JAMB questions.');return true}
function canVisit(p){
 if(admin()&&(paperAreas.includes(p)||entryAreas.includes(p)&&p!=='entryDesk'&&!isEntrance()))return !roleDenied()
 return true
}
const adminLinks=(rows)=>'<div class="adList">'+rows.map(([cmd,ic,t,s,r])=>cell(cmd,ic,t,s,r)).join('')+'</div>'
const adminStats=(...rows)=>'<div class="adStats">'+rows.map(([n,t,a])=>btn(a||'',`<b>${n}</b><small>${t}</small>`)).join('')+'</div>'
const amLabel=t=>'<div class="amLabel">'+t+'</div>'
const countPill=n=>'<span class="adCount">'+n+'</span>'
const blankState=(ic,t,s)=>`<div class="zeroBlock">${icon(ic,25)}<b>${t}</b><small>${s}</small></div>`
const adSearch=(id,pl,value='')=>`<div class="adSearch">${icon('search',17)}<input type="search" id="${id}" placeholder="${txt(pl)}" aria-label="${txt(pl)}" value="${txt(value)}"></div>`
const adState=(s,on=false)=>`<span class="adState ${on?'adOn':''}">${s}</span>`
const adminTabs=(a,list,j)=>`<div class="scrollPills adPills">${list.map((s,i)=>chip(a+':'+i,txt(s),i===j)).join('')}</div>`
const adminPair=(...fields)=>duo(...fields.map(v=>'<div>'+v+'</div>'))
const adCard=(s,c='')=>'<div class="adCard '+c+'">'+s+'</div>'
const shortAction=(cmd,ic,t)=>btn(cmd,icon(ic,21)+'<span>'+t+'</span>','adShortcut')
const actionGrid=rows=>'<div class="adActions">'+rows.map(r=>shortAction(...r)).join('')+'</div>'
const doneAdmin=(msg,mode='stay')=>{change(msg);close();if(mode==='back')back();else if(mode==='stay')repaint();else go(mode,'','root');toast(msg)}
const confirmAdmin=(heading,body,cmd,label,ic='check')=>sheet('adConfirm',heading,`<span class="adSeal">${icon(ic,28)}</span><p>${body}</p>${primary(cmd,label,ic)}${gap}${second('close','Cancel')}`)
const bellAdmin=()=>circ('activityFeed','bell','Notifications',readNotice||!acct().alerts?'':'dot')
function adminHome(){
 stampPapers()
 const cre=schoolRules.logo?'<img class="avatar" alt="" src="'+schoolRules.logo+'">':avatar(staff[0])
 const top=`<div class="top adHomeHead">${btn('nav:profile',cre,'','Profile')}<div class="grow"><b>${txt(schoolName)}</b><small>${txt(term)}</small></div>${bellAdmin()}</div>`
 const papersNow=activePapers()
 return frame(top,`<h1 class="adGreeting">Good ${greeting()}, ${txt(staff[0].split(' ')[0])}.</h1>
 ${btn('go:cloud',`<canvas width="410" height="410" class="adOrbit" aria-hidden="true"></canvas><span class="adSignal ${access[0]?'':'off'}">${access[0]?'Server online':'Server paused'}</span><span class="adDisplay">${quantity(papersNow.length,'live exam')}</span><span class="adSmall">${quantity(liveCount(),'active sitting')}</span><span class="accessLink">Manage access ${icon('arrow-up-right',16)}</span>`,'accessHero')}
 ${actionGrid([['go:live','activity','Live support'],['go:entrance','grad','Entrance'],['go:reports','trophy','Results'],['go:analytics','chart','Analytics']])}
 ${subtitle('Needs review','go:logs','Activity')}
 ${adminLinks([['go:pendingList','users','Student approvals',pending.length?'Waiting for admission':'All registrations reviewed',countPill(pending.length)],['go:decisions','grad','Entrance decisions','Common Entrance',countPill(applicants.filter(a=>a.decision==='Pending').length)],['go:warnings','shield','Exam warnings','Review by student or paper',countPill(incidents().length)]])}
 ${subtitle('Live exams','nav:papers')}${papersNow.slice(0,3).map(p=>adminPaperRow(p)).join('')||blankState('pause','No exams running','Start a prepared paper in Papers.')}${subtitle('School')}${adminStats([pupils.length,'Students','nav:people'],[teachers.length,'Teachers','staffList'],[classes.length,'Classes','go:classSetup'])}`,nav(),'dash')
}
function adminProfile(){
 const n=profiles[2][0]
 return root('Profile',btn('go:editMe',`${avatar(n)}<span class="grow"><b>${txt(n)}</b><small>@${txt(profiles[2][2])} · Administrator</small></span>${icon('edit',18)}`,'adIdentity')+
 subtitle('School management')+adminLinks([['go:settings','settings','School settings',txt(schoolName)],['go:cloud','server','Manage access','',adState(access[0]?'Online':'Paused',access[0])],['go:entrance','grad','Common Entrance'],['go:live','activity','Live support'],['go:attempts','clock','Exam attempts']])+
 subtitle('Insights')+adminLinks([['go:reports','trophy','Results & grades'],['go:analytics','chart','School analytics'],['go:usage','trend','Usage insights'],['go:warnings','shield','Warning logs'],['go:logs','book','Audit log']])+
 subtitle('Account')+adminLinks([['go:billing','key','Licence & payments'],['go:backups','server','Cloud backups'],['go:password','lock','Password'],['go:memory','sparkle','Copilot preferences'],['go:system','wifi','Connection & updates']])+toggle('theme','Dark appearance','',theme)+gap+second('logout','Sign out','logout'),bellAdmin())
}
function adminAccess(){
 const dial=Array.from({length:59},(_,j)=>`<path d="M90 12v${j%5===0?12:7}" transform="rotate(${j*4.7-136} 90 90)" style="--j:${j}"/>`).join('')
 return sub('Manage access',`<div class="powerFace ${access[0]?'powered':''}"><svg viewBox="0 0 180 154" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round">${dial}</svg>${btn('power:0','<svg viewBox="0 0 40 40" width="36" height="36" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M20 4v15M12 9a14 14 0 1 0 16 0"/></svg>','','Toggle online exam server','role="switch" aria-checked="'+access[0]+'"')}</div>
 <div class="serverTitle"><h2>Server ${access[0]?'online':'paused'}</h2><p>${access[0]?'Manage who can sign in to your school.':'Only administrators can sign in.'}</p></div>`+
 adCard(toggle('power:1','Teachers',access[0]?(access[1]?'Sign-in enabled':'Access paused'):'Server paused',access[1]&&access[0])+toggle('power:2','Students',access[0]?(access[2]?'Sign-in enabled':'Access paused'):'Server paused',access[2]&&access[0]))+
 adminLinks([['noticeDialog','mail','Sign-in notice',txt(schoolRules.notice||'Add a message for paused accounts')]])+subtitle('School account')+adminLinks([['copyId','copy','School ID',code,icon('copy',16)],['go:billing','key','Licence & payments'],['go:backups','server','Cloud backups'],['go:importStatus','download','Desktop import',quantity(syncLog.length,'change')+' waiting']]))
}
function drawOrbit(c){
 const ctx=c.getContext('2d'),start=performance.now()
 let last=0
 function frameNow(t){
 if(!c.isConnected)return
 if(!reduce.matches)requestAnimationFrame(frameNow)
 if(t-last<32&&!reduce.matches)return
 last=t
 const s=reduce.matches?.9:(t-start)*.001
 ctx.clearRect(0,0,410,410)
 const scale=reduce.matches?1:1-(1-cap(s/.78))**3
 for(let j=0;j<38;j++){
 const u=j/37,angle=u*TAU+s*.28,h=sin(s*.7+u*TAU)*.23+.53
 ctx.beginPath()
 for(let k=0;k<=94;k++){
 const a=TAU*k/94,r=(99+44*cos(a))*(1+.11*cos(3*angle+s)),x=r*cos(angle),y=r*sin(angle),z=68*sin(a)+23*cos(3*angle+s)
 const d=.56*y-.83*z,depth=.83*y+.56*z
 const factor=(1+depth*.001)*scale
 ctx.lineTo(204+factor*(.89*x+.46*d),200+factor*(.89*d-.46*x)+8*sin(s))
 }
 ctx.strokeStyle='rgba(255,255,255,'+(h+.19*sin(angle))+')';ctx.lineWidth=1.9;ctx.stroke()
 }
 }
 frameNow(start)
}
function principalMotion(style){
 if(!admin())return
 if($('.adOrbit'))drawOrbit($('.adOrbit'))
 if(page==='compose')mountFields(app)
 if(style==='still')return
 const items=[...document.querySelectorAll('.adList,.adCard,.adStats,.adIdentity,.adPaper,.adShortcut,.adStrip,.adPerson,.adBanner,.adMetric,.adSection,.adCase,.adEvent,.adScore')]
 items.slice(0,13).forEach((el,i)=>motion(el,[{opacity:0,transform:'translateY(17px) scale(.975)'},{opacity:1,transform:'none'}],475,38*i))
 document.querySelectorAll('.adBar i').forEach((el,i)=>motion(el,[{transform:'scaleX(0)'},{transform:'none'}],780,65*i))
}
function principalView(){
 if(student())return
 const entry=admissionsView()
 if(entry!=null)return entry
 if(!admin())return
 if(page==='home')return adminHome()
 if(page==='profile')return adminProfile()
 if(page==='cloud')return adminAccess()
 if(page==='editMe'||page==='password'||page==='system')return adminAccount()
 if(['memory','library','favorites','toolbox','copilot'].includes(page))return
 if(page==='workspace')return adminProfile()
 return oversightView()??directoryView()??recordsView()??schoolView()??adminHome()
}
function directAction(a,x,i,el){
 if(student())return false
 if(admissionAction(a,x,i,el))return true
 if(!admin())return false
 if(['addQ','editQ','saveQ','saveNext','deleteQ','fromBank','copyQuestions','part','bundle','saveExam','saveSettings','create','duplicatePaper','publish','stop','newGroup','savePart','saveBundle','importDraft','applyImport','importHere','buildJamb','applyDraft','startPlan','approvePlan','planWizard','assignSave','sectionSave','sectionAdd','sectionRemove','assignSection','savePaper','removePaper','inGroup','inSection','dropPart','orderPart','dropGroup','ce','startPrompt','draftAssist','draftMore','improvePlan','freshPaper','createJamb','deleteExam','correct','insertFormula','formula'].includes(a)||a==='sheet'&&['create','library','deleteQ'].includes(x))return roleDenied()
 if(oversightAction(a,x,i,el)||directoryAction(a,x,i,el)||recordsAction(a,x,i,el)||schoolAction(a,x,i,el))return true
 switch(a){
 case 'nav':if(x==='people'){directoryTab=0;peopleQuery='';peopleClass='All';peopleTrack='All'}if(x==='papers')resetDesk();return false
 case 'aiPeople':directoryTab=i;peopleClass=peopleTrack='All';peopleQuery='';go('people','','root');break
 case 'activityFeed':readNotice=true;go('logs');break
 case 'power':case 'access':{
 if(i&&!access[0]){toast('Turn on the server to change role access.');break}
 const noun=['the exam server','teacher access','student access'][i]
 confirmAdmin((access[i]?'Pause ':'Restore ')+noun+'?',(i?['','Teachers','Students'][i]:'Teachers and students')+(access[i]?' will be unable to sign in.':' will follow the enabled access settings.')+' Admin access stays available.','setPower:'+i,access[i]?'Pause access':'Restore access',access[i]?'pause':'play');break}
 case 'setPower':
 access[i]=!access[i];if(!i&&access[0]&&!access[1]&&!access[2])access[1]=access[2]=true
 doneAdmin(['Exam server','Teacher access','Student access'][i]+(access[i]?' enabled':' paused'))
 motion($('.powerFace button'),[{transform:'scale(.78)'},{transform:'scale(1.09)',offset:.62},{transform:'none'}],480);break
 case 'noticeDialog':sheet('notice','Sign-in notice',hintLine('Shown when a teacher or student tries to sign in during a pause.')+gap+'<textarea rows="4" id="portalNotice" maxlength="280" aria-label="Message">'+txt(schoolRules.notice)+'</textarea>'+gap+primary('setNotice','Save notice','check'));break
 case 'setNotice':schoolRules.notice=val('portalNotice');doneAdmin('Sign-in notice saved');break
 case 'copyId':copyMessage(code);break
 default:return false
 }
 return true
}
function schoolReply(t,prompt){
 const d=t[4],id=t[3]
 if(/(start|launch|stop|pause).*(exam|paper)/i.test(prompt)){t[1]='Select an exam in Papers, check its status, then use the start or stop button. Live support controls individual timers.';d.adminNext=true;d.next=['Open Papers?','nav:papers'];t[2]='';return}
 if(/(import|upload|question|exam|paper)/i.test(prompt)&&/^(where |how |can i )/i.test(prompt)){t[1]='Choose Common Entrance in Papers to create an entrance exam. For other papers, ask the assigned teacher to update the questions.';d.adminNext=true;d.next=['Open Common Entrance?','go:entrance'];t[2]='';return}
 if(id==='ce-questions'||/entrance|\bce\b/i.test(prompt)&&/draft|plan|create|add/i.test(prompt)){
 t[1]='Open Common Entrance to prepare questions in an admissions paper.';d.adminNext=true;d.next=['Open Common Entrance?','go:entrance'];t[2]='';return
 }
 if(id==='generate'||id==='blueprint'||id==='forms'){d.adminNext=true;d.next=['Go to Common Entrance?','go:entrance'];t[2]='';return}
 const dest={classes:'classSetup',subjects:'subjects',admins:'people',teachers:'people','ce-staff':'delegates',handover:'people','usage-insights':'usage',cutoff:'cutoff','new-term':'importStatus',students:'people',promote:'progression'}
 if(id==='ce')t[1]=entryPapers.length+' entrance exams and '+applicants.length+' applicants. '+applicants.filter(v=>v.decision==='Pending').length+' decisions are pending.'
 if(id==='cutoff')t[1]='Try a pass mark and seat capacity against your completed entrance results.'
 if(id==='ce-staff')t[1]=grants.length+' active Common Entrance permissions.'
 if(id==='web'){d.adminNext=true;t[1]='Live web search is unavailable. I can help you review access, papers and approvals.';t[2]='';d.next=['Review the school?','quick:audit-school'];return}
 if(['admins','teachers','students','handover'].includes(id)){d.adminNext=true;t[2]='';d.next=['Open the directory?','aiPeople:'+(id==='admins'?2:id==='students'?0:1)];return}
 if(dest[id]){d.adminNext=true;t[2]='';d.next=['Open '+({classSetup:'class structure',people:'the directory',delegates:'delegated access',usage:'usage insights',cutoff:'the cutoff simulator',importStatus:'desktop imports'}[dest[id]]||dest[id])+'?','go:'+dest[id]]}
}

function adminAccount(){
 const [name,,user]=profiles[2],a=acct()
 if(page==='editMe')return sub('Edit profile',`<div class="personPic"><div id="photo">${avatar(name)}</div><input type="file" accept="image/png,image/jpeg,image/webp" hidden id="pick"><div class="adPhotoLinks">${link('choosePic','Choose photo','upload')}${link('removePic','Remove')}</div></div>`+field('Display name','myName',name)+field('Contact email','contact',a.contact,'Optional','email')+check('Show school notifications','notices',a.alerts)+adminLinks([['','shield','Administrator','@'+txt(user)],['','grad',txt(schoolName),code]]),primary('saveMe','Save profile','check'))
 if(page==='password')return sub('Password',banner('Change password','Choose at least eight characters.',icon('lock',24))+field('Current password','old','','','password')+field('New password','fresh','','','password')+field('Repeat new password','repeat','','','password')+check('Show passwords','visiblePw'),primary('savePW','Update password','check'))
 return sub('Connection & updates',banner('School cloud',txt(schoolName),adState(offline?'Offline':'Connected',!offline))+adminLinks([['go:cloud','wifi','Server access',access[0]?'Online':'Paused'],['go:importStatus','download','Desktop import',quantity(syncLog.length,'change')+' waiting'],['go:backups','server','Backups',snapshots[0]?.when||'None']])+subtitle('Application')+adminLinks([[updated?'':'update','refresh',updated?'Up to date':'Update available','Version 3.1']]))
}

