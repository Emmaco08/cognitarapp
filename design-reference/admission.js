let entryPaper=null,decisionTab=0,entryFilter=0,ceSelected=new Set(),admissionSearch=''
const entrancePrefs={institution:schoolName,profile:'Medium',title:'Common Entrance',session:'2026/27',batch:'First batch',cutoff:60,visibility:'After decision',open:true}
const tiers=['Questions only','Exam manager','Full access']
const makeEntry=(name,cls,mins,cut,qs=[])=>setupPaper({...paper(name,qs,mins,'grad',false),cls,cut,subject:'Entrance',ce:true})
const entryPapers=[makeEntry('Junior entrance','JSS 1',45,60,[...maths.map(v=>({...v,section:'Quantitative'})),{...jambQs[0],section:'English'}])]
let grants=[{name:teachers[0],paper:entryPapers[0],tier:0}]
const applicants=['Adaeze Eke','Daniel Ali','Grace Musa','Sade Ayo'].map((name,j)=>({name,paper:entryPapers[0],score:[82,58,75,null][j],decision:j===2?'Approved':'Pending',id:'CE-10'+(j+1),email:'',phone:''}))
let candidateNo=105
function tierFor(p){
 if(admin())return 2
 if(!policies[3])return -1
 return Math.max(-1,...grants.filter(g=>g.name===teachers[0]&&(!g.paper||p===g.paper)).map(g=>g.tier))
}
const allowedEntries=()=>entryPapers.filter(p=>tierFor(p)>=0)
const accessibleApplicants=()=>applicants.filter(a=>tierFor(a.paper)>=2)
const entryMenu=()=>allowedEntries().filter(p=>tierFor(p)===2)
const applicantLabel=a=>a.score==null?'Not taken':a.score+'% · '+a.decision
function entranceHome(){
 const list=allowedEntries(),full=admin()||entryMenu().length>0
 return sub('Common Entrance',banner(txt(entrancePrefs.title),txt(entrancePrefs.session)+' · '+txt(entrancePrefs.batch),adState(entrancePrefs.open?'Registration open':'Registration closed',entrancePrefs.open))+
 (full?actionGrid([['go:decisions','users','Applicants'],['go:cutoff','target','Cutoff'],['go:merit','trophy','Merit list'],['go:ceLive','activity','Live']]):'')+
 subtitle('Entrance papers')+(list.map(p=>cell('openEntry:'+entryPapers.indexOf(p),'grad',txt(p.name),txt(p.cls)+' · '+quantity(p.qs.length,'question')+' · '+p.mins+' min',adState(p.live?'Live':'Draft',p.live))).join('')||blankState('grad',admin()?'No entrance papers':'No papers assigned',admin()?'Create your first admissions exam.':'Your administrator can grant access.'))+
 (full?subtitle('Reports')+adminLinks([['go:entryInsights','chart','Entrance analytics','Scores, warnings & decisions']]):'')+(admin()?subtitle('Administration')+adminLinks([['go:delegates','shield','Teacher access',quantity(grants.length,'permission')],['go:ceSettings','sliders','Entrance settings','Registration, batch & score visibility']]):''),admin()?primary('newEntry','New entrance exam','plus'):'')
}
function entryForm(p){
 return sub(p?'Entrance settings':'New entrance exam',title('Paper details','Common Entrance')+field('Title','ceTitle',p?.name,'e.g. Junior entrance')+field('Description','ceDescription',p?.description)+field('Admission class','ceTarget',p?.cls||'JSS 1')+adminPair(field('Minutes','ceDuration',p?.mins||45,'','number'),field('Pass mark (%)','ceCut',p?.cut??entrancePrefs.cutoff,'','number'))+select('Calculator','ceCalc',['None','Simple','Scientific'],p?.calculator||'None')+adminPair(field('Warning limit','ceWarn',p?.warningLimit||5,'','number'),field('Question limit','ceTotal',p?.totalLimit||0,'','number'))+hintLine('Set the limit to 0 for all questions. Groups stay together.'),primary('saveEntry',p?'Save settings':'Create entrance exam','check'))
}
function entryDesk(p){
 const can=tierFor(p)>=1,full=tierFor(p)===2
 return sub('Entrance paper',banner(txt(p.name),txt(p.cls)+' · '+p.mins+' min · '+p.cut+'% cutoff',adState(p.live?'Live':'Draft',p.live))+(p.description?hintLine(txt(p.description)):'')+
 adminStats([p.parts.length,'Sections','go:organise'],[p.qs.length,'Questions','go:preview'],[assemble(p,true).length,'Per student'])+
 actionGrid([['go:preview','eye','Preview'],['go:organise','layers','Structure'],...(!p.live?[['go:bank','book','Bank'],['ceAssist','activity','Copilot']]:[['adExport','download','Export']])])+
 (full?cell('entryCandidates','users','Applicants',quantity(applicants.filter(a=>a.paper===p).length,'candidate')):'')+
 (can&&!p.live?cell('editEntry','settings','Exam settings'):'')+
 p.parts.map((s,j)=>subtitle(txt(s.name),p.live?'':'inSection:'+j,'+ Add')+p.qs.map((q,n)=>q.section===s.name?cell((p.live?'previewQ:':'editQ:')+n,'doc',rich(q.t),q.level||'Medium'):'').join('')).join('')+
 (p.qs.length?'':blankState('edit','Add your questions','Write a question or pick one from the bank.'))+
 (admin()&&!p.live?gap+second('deleteEntry','Delete exam','trash'):''),
 (!p.live?second('addQ','Question','plus'):'')+(can?primary('toggleEntry',p.live?'Stop exam':'Start exam',p.live?'pause':'play'):''))
}
function chosenEntries(){
 const list=entryMenu()
 return entryFilter&&list[entryFilter-1]?[list[entryFilter-1]]:list
}
const entrySelect=()=>select('Entrance paper','appPaper',entryMenu().map(p=>p.name),chosenEntries()[0]?.name)
function candidateRows(){
 const list=accessibleApplicants().filter(a=>chosenEntries().includes(a.paper)&&(!decisionTab||a.decision===['','Pending','Approved','Rejected'][decisionTab])&&(a.name+a.id).toLowerCase().includes(admissionSearch.toLowerCase()))
 return list.map(a=>`<div class="adCase">${check('','adPick'+applicants.indexOf(a),ceSelected.has(a))}${cell('candidateFile:'+applicants.indexOf(a),avatar(a.name),txt(a.name),txt(a.id)+' · '+txt(a.paper.name),adState(a.score==null?'Waiting':a.score+'%',a.decision==='Approved'))}</div>`).join('')||blankState('users','No matching applicants','Change the paper or decision filter.')
}
function decisions(){
 return sub('Applicants',select('Paper','ceFilter',['All papers',...entryMenu().map(v=>v.name)],entryFilter?chosenEntries()[0]?.name:'')+gap+adSearch('adFind','Applicant or ID',admissionSearch)+adminTabs('decisionTab',['All','Pending','Approved','Rejected'],decisionTab)+subtitle('Review queue','cePickAll','Select scored')+'<div id="applicants">'+candidateRows()+'</div>',second('decision:Rejected','Reject','x')+primary('decision:Approved','Approve','check'),circ('newCandidate','plus','Register applicant','solid'))
}
function meritData(){
 const p=entryMenu()[$('#appPaper')?.selectedIndex]||chosenEntries()[0],scored=applicants.filter(a=>a.paper===p&&a.score!=null).sort((a,b)=>b.score-a.score)
 const mark=$('#simCut')?+val('simCut'):p?.cut||0,seats=+val('seatCount')||2
 const pass=scored.filter(a=>a.score>=mark)
 return {scored,pass,seats,mark,p}
}
function meritList(sim){
 const {scored,pass,seats,mark}=meritData()
 return adminStats([scored.length?Math.round(pass.length/scored.length*100)+'%':'–','Pass rate'],[scored.filter(a=>Math.abs(a.score-mark)<=3).length,'Borderline'],[sim?Math.min(seats,pass.length):scored.length,sim?'Seats filled':'Scored'])+
 subtitle('Ranked applicants')+(scored.map((a,j)=>cell('candidateFile:'+applicants.indexOf(a),'<span class="rank">'+(j+1)+'</span>',txt(a.name),sim?(a.score<mark?'Below cutoff':j<seats?'Within capacity':'Waitlist'):a.decision,adState(a.score+'%',a.score>=mark))).join('')||note('No submitted scripts yet.'))
}
function meritScreen(sim){
 return sub(sim?'Cutoff simulator':'Merit list',entrySelect()+(sim?field('Seat capacity','seatCount',2,'','number','min="1"')+`<div class="cutSlider"><b>Pass mark</b><strong id="cutNum">${chosenEntries()[0]?.cut}%</strong></div><input type="range" min="1" max="100" id="simCut" value="${chosenEntries()[0]?.cut}">`+hintLine('Move the slider to test a cutoff. Decisions stay unchanged.'):'')+'<div id="meritData">'+meritList(sim)+'</div>',sim?primary('applyCut','Save cutoff','check'):second('entryCsv','CSV','download')+second('entryExcel','Excel','download')+circ('printMerit','print','Print merit list'))
}
function delegation(){
 return sub('Teacher access',title('Delegation','Choose which entrance exams each teacher can manage.')+select('Teacher','delegate',teachers)+select('Scope','grantPaper',['All entrance exams',...entryPapers.map(p=>p.name)])+select('Permission','grantTier',tiers)+hintLine('Managers can edit sections and start exams. Full access also includes admissions and applicant records.')+primary('grantEntry','Grant access','plus')+subtitle('Current permissions')+(grants.map((g,j)=>cell('revokeEntry:'+j,avatar(g.name),txt(g.name),txt(g.paper?.name||'All entrance exams')+' · '+tiers[g.tier],icon('x',16))).join('')||note('No delegated access.')))
}
function admissionsView(){
 const f=entrancePrefs,p=entryPaper
 if(page==='entryInsights')return admissionAnalytics()
 if(page==='entrance')return entranceHome()
 if(page==='entryForm')return entryForm(arg==='edit'?p:null)
 if(isEntrance()){
 if(tierFor(p)<0)return entranceHome()
 if(page==='entryDesk')return entryDesk(p)
 if(page==='compose')return writeQuestion(p)
 if(page==='preview')return paperPreview(p)
 if(page==='bank')return bankScreen()
 if(page==='organise')return arrange(tierFor(p)===0?{...p,live:true}:p)
 }
 if(page==='delegates')return delegation()
 if(page==='decisions')return decisions()
 if(page==='ceLive')return sub('Entrance support',title('Live sittings','Common Entrance')+accessibleApplicants().filter(v=>v.live).map(a=>cell('ceSession:'+applicants.indexOf(a),avatar(a.name),txt(a.name),txt(a.paper.name),tag(a.paused?'Paused':'Writing'))).join('')+(accessibleApplicants().some(v=>v.live)?gap+second('cePauseAll','Pause all','pause')+gap+second('ceResumeAll','Resume all','play')+gap+second('ceForceAll','Force submit all','stop'):blankState('clock','No active sittings','Start a paper, then open a registered applicant to try a sitting.')))
 if(page==='cutoff'||page==='merit')return meritScreen(page==='cutoff')
 if(page==='ceSettings')return sub('Entrance settings',field('Portal title','ePortal',f.title)+field('Institution','institution',f.institution)+select('Monitoring','eProfile',['None','Low','Medium','Strict'],f.profile)+adminPair(field('Session','eSession',f.session),field('Batch','eBatch',f.batch))+field('Default cutoff (%)','eDefault',f.cutoff,'','number')+select('Result visibility','eVis',['Hidden','After decision','Immediate'],f.visibility)+check('Allow public applicant registration','ePublic',f.open),primary('savePortal','Save settings','check'))
}
document.addEventListener('input',({target:t})=>{
 if(t.id==='adFind'){admissionSearch=t.value;ceSelected.clear();$('#applicants').innerHTML=candidateRows()}
 if(t.id==='ceFilter'){entryFilter=t.selectedIndex;ceSelected.clear();$('#applicants').innerHTML=candidateRows()}
 if(t.id.startsWith('adPick')){const a=applicants[Number(t.id.slice(6))];t.checked?ceSelected.add(a):ceSelected.delete(a)}
 if($('#meritData')&&['appPaper','simCut','seatCount'].includes(t.id)){
 if(t.id==='appPaper'&&$('#simCut'))$('#simCut').value=entryMenu()[t.selectedIndex].cut
 if($('#cutNum'))$('#cutNum').textContent=val('simCut')+'%'
 $('#meritData').innerHTML=meritList(page==='cutoff')
 }
})
function admissionAction(k,x,i,el){
 const p=entryPaper
 if(k==='go'&&x==='decisions'){entryFilter=0;decisionTab=0;admissionSearch='';ceSelected.clear()}
 if(k==='go'&&['merit','cutoff'].includes(x))entryFilter=0
 if(k==='go'&&['merit','cutoff','decisions'].includes(x)&&!entryMenu().length){toast('Create an entrance exam first.');return true}
 if(isEntrance()){
 const editKeys='addQ editQ saveNext saveQ deleteQ correct inGroup inSection copyQuestions formula insertFormula fxOpen putSymbol styleText'.split(' ')
 const structure='newGroup bundle part orderPart dropPart savePart saveBundle dropGroup addGroupPic clearGroupPic'.split(' ')
 if((p.live&&[...editKeys,...structure].includes(k))||(tierFor(p)===0&&structure.includes(k))){toast('Editing is unavailable.');return true}
 if([...structure,...editKeys,'inspectQ','previewQ','nextPreview','prevPreview'].includes(k)||fxState){
 if(builderAction(k,x,i)||mathAction(k,x,i))return true
 if(k==='correct'){document.querySelectorAll('[data-a^="correct:"]').forEach((b,j)=>{b.classList.toggle('on',i===j);b.setAttribute('aria-pressed',i===j)});return true}
 if(k==='deleteQ'){p.qs.splice(editIndex,1);doneAdmin('Entrance question removed','back');return true}
 if(k==='previewQ'){previewQ=i;go('preview');return true}
 if(k==='nextPreview'||k==='prevPreview'){previewQ+=k==='nextPreview'?1:-1;render();return true}
 }
 if(k==='sheet'&&x==='deleteQ'){confirmAdmin('Remove question?','This removes it from the entrance paper.','deleteQ','Remove','trash');return true}
 if(k==='adExport'){desktopExport(p).catch(()=>toast('Unable to export'));return true}
 }
 switch(k){
 case 'openEntry':resetBuilder();entryPaper=entryPapers[i];go('entryDesk');break
 case 'newEntry':if(admin())go('entryForm');break
 case 'editEntry':go('entryForm','edit');break
 case 'saveEntry':{
 const edit=arg==='edit',name=val('ceTitle'),cls=val('ceTarget'),mins=+val('ceDuration'),cut=+val('ceCut')
 if(!edit&&!admin()||edit&&tierFor(p)<1)break
 if(!validInt('ceTotal',0,500)||!validInt('ceDuration',edit?5:10,360)){toast('Check the time and question limits.');break}
 if(!name||!cls||entryPapers.some(v=>v.name===name&&(!edit||v!==p))||!validInt('ceCut',1,100)||!validInt('ceWarn',1,100)){toast('Check title, class, minutes and pass mark.');break}
 if(!edit){entryPaper=makeEntry(name,cls,mins,cut);entryPapers.push(entryPaper)}
 Object.assign(entryPaper,{name,cls,mins,cut,totalLimit:+val('ceTotal'),description:val('ceDescription'),calculator:val('ceCalc'),calc:val('ceCalc')!=='None',warningLimit:+val('ceWarn')})
 if(edit)doneAdmin('Entrance settings saved','back')
 else{change('Entrance exam created');page='entryDesk';render();toast('Entrance draft created')}break}
 case 'deleteEntry':if(admin()&&!p.live)confirmAdmin('Delete entrance exam?',txt(p.name)+' and its applicant records will be removed.','removeEntry','Delete exam','trash');break
 case 'removeEntry':if(!admin()||p.live)break
 applicants.filter(a=>a.paper===p).forEach(a=>applicants.splice(applicants.indexOf(a),1));grants=grants.filter(g=>g.paper!==p);entryPapers.splice(entryPapers.indexOf(p),1);entryPaper=null;doneAdmin('Entrance exam deleted','back');break
 case 'toggleEntry':if(!assemble(p,true).length){toast('Include an active question first.');break}
 if(applicants.some(a=>a.paper===p&&a.live)){toast('Finish active entrance sittings first.');break}
 confirmAdmin(p.live?'Stop entrance exam?':'Start entrance exam?',txt(p.name)+' · '+p.mins+' minutes · '+p.cut+'% cutoff','confirmEntry',p.live?'Stop exam':'Start exam',p.live?'pause':'play');break
 case 'confirmEntry':if(tierFor(p)>=1){p.live=!p.live;doneAdmin('Entrance paper '+(p.live?'started':'stopped'))}break
 case 'ceAssist':if(!isEntrance()||p.live)break;sheet('ceAI','Draft with Copilot',hintLine('Choose questions for '+txt(p.name)+'. Review the answer keys before starting.')+select('Section','ceSection',p.parts.map(s=>s.name))+[...maths,...practiceSet().filter(q=>q.section==='English')].map((q,j)=>check(txt(q.t),'ceQ'+j)).join('')+gap+primary('acceptCe','Add selected','plus'));break
 case 'acceptCe':{
 const qs=[...maths,...practiceSet().filter(q=>q.section==='English')].filter((q,j)=>saveField('ceQ'+j))
 if(!qs.length){toast('Select a question.');break}
 if(isEntrance()&&!p.live)p.qs.push(...qs.map(v=>({...copyItem(v),section:val('ceSection')})))
 doneAdmin('Questions added');break}
 case 'entryCandidates':entryFilter=entryMenu().indexOf(p)+1;ceSelected.clear();decisionTab=0;admissionSearch='';go('decisions');break
 case 'newCandidate':sheet('applicantForm','Register applicant',entrySelect()+field('Full name','appName')+field('Username · Optional','candidateUser','','Generated from name')+field('Temporary password · Optional','candidatePassword','','Generate automatically','password')+field('Parent email · Optional','parentMail','','','email')+field('Parent phone · Optional','parentPhone','','','tel')+gap+primary('registerWalkIn','Register','plus'));break
 case 'registerWalkIn':{
 const name=val('appName')
 if(!name||!$('#parentMail').checkValidity()){toast('Check name and email.');break}
 const user=val('candidateUser')||name.toLowerCase().replaceAll(' ','.')
 if(applicants.some(a=>user.toLowerCase()===candidateLogin(a).toLowerCase())){toast('Choose a different username.');break}
 const pw=val('candidatePassword')||'CE-'+(candidateNo+1027)
 applicants.push({name,user,email:val('parentMail'),phone:val('parentPhone'),id:'CE-'+candidateNo++,paper:entryMenu()[$('#appPaper').selectedIndex],score:null,decision:'Pending'})
 entryFilter=0;decisionTab=0;admissionSearch='';ceSelected.clear();doneAdmin('Applicant registered');sheet('candidatePass','Applicant registered',hintLine(txt(name))+tabular('',[['Username',user],['Temporary password',pw]])+primary('close','Done',''));break}
 case 'decisionTab':decisionTab=i;ceSelected.clear();repaint();break
 case 'cePickAll':ceSelected.clear();document.querySelectorAll('[id^=adPick]').forEach(t=>{const a=applicants[+t.id.slice(6)];t.checked=a.score!=null;if(t.checked)ceSelected.add(a)});if(!ceSelected.size)toast('No completed attempts.');break
 case 'candidateFile':{
 const a=applicants[i]
 sheet('applicant',txt(a.name),hintLine(txt(a.id+' · '+a.paper.name)) + note(txt([a.email,a.phone].filter(Boolean).join(' · ')||'No contact details'),applicantLabel(a))+
 tabular('',[['Username',candidateLogin(a)],['Cutoff',a.paper.cut+'%'],['Decision',a.decision],['Review note',a.note||'–']])+second('appCsv:'+i,'Export record','download')+gap+
 (a.live?second('ceSession:'+i,'Manage sitting','activity'):a.score!=null?second('resetApplicant:'+i,'Reset attempt','undo'):a.paper.live?primary('ceBegin:'+i,'Start sitting','play'):'')+gap+(!a.live?second('deleteCandidate:'+i,'Delete applicant','trash'):''));break}
 case 'deleteCandidate':case 'resetApplicant':confirmAdmin(k==='deleteCandidate'?'Remove applicant?':'Reset attempt?',txt(applicants[i].name)+' · '+txt(applicants[i].paper.name),(k==='deleteCandidate'?'removeCandidate:':'resetCe:')+i,'Confirm');break
 case 'removeCandidate':ceSelected.delete(applicants[i]);applicants.splice(i,1);doneAdmin('Applicant removed');break
 case 'resetCe':Object.assign(applicants[i],{decision:'Pending',score:null});doneAdmin('Attempt reset');break
 case 'decision':if(!ceSelected.size||[...ceSelected].some(a=>a.score==null)){toast('Select applicants with completed attempts.');break}
 reviewAdmissions(x);break
 case 'applyDecision':ceSelected.forEach(a=>{a.decision=x;a.note=val('decisionNote');if(x==='Approved'&&!pupils.includes(a.name)){pupils.push(a.name);assignments[a.name]=a.paper.cls;if(!classes.includes(a.paper.cls))classes.push(a.paper.cls)}});ceSelected.clear();doneAdmin('Decisions saved');break
 case 'savePortal':if(!val('ePortal')||!val('eSession')||!validInt('eDefault',1,100)){toast('Check the title, session and cutoff.');break}
 Object.assign(entrancePrefs,{title:val('ePortal'),profile:val('eProfile'),institution:val('institution'),session:val('eSession'),batch:val('eBatch'),cutoff:+val('eDefault'),open:saveField('ePublic'),visibility:val('eVis')});doneAdmin('Portal settings saved','back');break
 case 'grantEntry':{const name=val('delegate'),paper=entryPapers[$('#grantPaper').selectedIndex-1]||null
 grants=grants.filter(g=>g.name!==name||g.paper!==paper);grants.push({name,paper,tier:$('#grantTier').selectedIndex});doneAdmin('Permission granted');break}
 case 'revokeEntry':grants.splice(i,1);doneAdmin('Permission revoked');break
 case 'appCsv':exportApplicants([applicants[i]]);break
 case 'ceRoster':exportApplicants(accessibleApplicants());break
 case 'ceBatch':{
 const eligible=accessibleApplicants().filter(a=>a.decision==='Pending'&&a.score!=null&&((a.score>=a.paper.cut)===(x==='Approved')))
 if(!eligible.length){toast('No pending scores match this cutoff.');break}
 ceSelected=new Set(eligible);reviewAdmissions(x);break}
 case 'clearCe':confirmAdmin('Clear entrance warnings?',x==='all'?'Remove all visible events.':txt(applicants[i].name),'purgeCe:'+x,'Clear','trash');break
 case 'purgeCe':(x==='all'?accessibleApplicants():[applicants[i]]).forEach(a=>a.warnings=0);doneAdmin('Entrance warnings cleared');break
 case 'ceResetBulk':case 'ceDeleteBulk':
 if(accessibleApplicants().some(a=>a.live)){toast('Finish active entrance sittings first.');break}
 confirmAdmin(k==='ceResetBulk'?'Reset all attempts?':'Delete all applicants?',quantity(accessibleApplicants().length,'applicant')+' across your entrance papers. Existing enrolments stay in place.','clearEntrance:'+k,'Confirm','trash');break
 case 'clearEntrance':accessibleApplicants().forEach(a=>{if(x==='ceDeleteBulk')applicants.splice(applicants.indexOf(a),1);else Object.assign(a,{decision:'Pending',note:'',score:null,warnings:0})});ceSelected.clear();doneAdmin('Entrance records updated');break
 case 'applyCut':meritData().p.cut=+val('simCut');change('Cutoff updated');toast('Cutoff saved');break
 case 'printMerit':case 'entryExcel':case 'entryCsv':{
 const {scored,p}=meritData(),data=[['Applicant','ID','Score','Decision'],...scored.map(a=>[a.name,a.id,a.score+'%',a.decision])],table='<table>'+data.map(v=>'<tr>'+v.map(t=>'<td>'+txt(t)+'</td>').join('')+'</tr>').join('')+'</table>'
 if(k==='printMerit')printable(p.name,table)
 else if(k==='entryExcel')downloadFile('merit.xls',table,'application/vnd.ms-excel')
 else downloadFile('merit.csv',data.map(row=>row.map(csvField).join(',')).join('\n'),'text/csv');break}
 default:return entryLiveAction(k,x,i)
 }
 return true
}

applicants[1].warnings=1
const candidateLogin=a=>a.user||a.name.toLowerCase().replaceAll(' ','.')
function admissionAnalytics(){
 const list=accessibleApplicants(),completed=list.filter(a=>a.score!=null),warnings=list.filter(a=>a.warnings)
 const avg=completed.length?Math.round(completed.reduce((n,a)=>n+a.score,0)/completed.length)+'%':'–'
 return sub('Entrance analytics',banner(avg+' average',quantity(completed.length,'completed attempt'),amLabel('Common Entrance'))+
 adminStats([list.filter(a=>a.decision==='Pending').length,'Pending'],[list.filter(a=>a.decision==='Approved').length,'Approved'],[list.filter(a=>a.decision==='Rejected').length,'Rejected'])+
 subtitle('Scores by applicant')+(completed.length?bars(completed.map(a=>[a.name,a.score,'candidateFile:'+applicants.indexOf(a)])):note('No scored applicants.'))+
 subtitle('Review by cutoff')+adminLinks([['ceBatch:Approved','check-circle','Approve passing scores','Pending applicants at or above their cutoff'],['ceBatch:Rejected','x-circle','Reject below cutoff','Pending applicants below their cutoff']])+
 subtitle('Warnings',warnings.length?'clearCe:all':'','Clear all')+(warnings.length?adminLinks(warnings.map(a=>['clearCe:'+applicants.indexOf(a),'alert',txt(a.name),txt(a.paper.name)+' · '+quantity(a.warnings,'warning'),icon('trash',17)])):hintLine('No entrance warnings.'))+
 (admin()&&list.length?subtitle('Manage records')+adminLinks([['ceResetBulk','undo','Reset all attempts'],['ceDeleteBulk','trash','Remove all applicants']]):''),second('ceRoster','Export applicants','download'))
}
function reviewAdmissions(x){
 const approving=x==='Approved'
 sheet('decision',approving?'Approve & enrol?':'Reject applications?',note(txt([...ceSelected].map(a=>a.name).join(', ')),quantity(ceSelected.size,'applicant'))+field('Review note · Optional','decisionNote','','','text','maxlength="240"')+gap+primary('applyDecision:'+x,approving?'Approve':'Reject',approving?'check':'x')+gap+second('close','Cancel'))
}
function exportApplicants(set){
 const data=[['Name','Exam','ID','Username','Score','Decision','Review note'],...set.map(a=>[a.name,a.paper.name,a.id,candidateLogin(a),a.score??'',a.decision,a.note||''])]
 downloadFile('applicants.csv',data.map(r=>r.map(csvField).join(',')).join('\n'),'text/csv')
}

