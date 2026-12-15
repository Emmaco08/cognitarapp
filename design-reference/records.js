const extraResults=[{student:'David John',name:'English Language',cls:'SS 3',date:'11 Dec',score:27,total:40,open:true},{student:'Maryam Musa',name:'Chemistry',cls:'SS 2',date:'09 Dec',score:19,total:40,open:false},{student:'Ifeoma Obi',name:'Geography',cls:'SS 2',date:'07 Dec',score:32,total:40,open:true}]
assignments['Maryam Musa']='SS 2';assignments['Ifeoma Obi']='SS 2'
const allScripts=()=>[...results,...extraResults]
const meanOf=set=>set.length?Math.round(set.reduce((sum,r)=>sum+percent(r),0)/set.length):0
const studentNameFor=r=>r.student||pupils[0]
const classOf=r=>r.cls||'SS 3'
let viewedScript=null,scoreFilter=0,recordQuery='',recordClass='All',analyticsClass='',logRole=0,warningMode=0,usagePeriod=0,supportQuery='',recordIndex=0
let flagsLog=[{name:'David John',paper:'Biology',reason:'Left the exam screen',time:'09:41'},{name:'David John',paper:'Biology',reason:'Returned after a connection loss',time:'09:47'}]
const incidents=()=>flagsLog
const validInt=(id,min,max)=>val(id)!==''&&Number.isInteger(+val(id))&&+val(id)>=min&&+val(id)<=max
function recordRow(r){
 return btn('viewScript:'+allScripts().indexOf(r),`<span class="scoreBlock">${txt(computedGrade(percent(r)))}</span><span class="grow"><b>${txt(r.name)}</b><small>${txt(studentNameFor(r))} · ${txt(classOf(r))}</small></span><span class="scoreEnd">${percent(r)}%<small>${r.open?'Released':'Held'}</small></span>`,'adScore')
}
function tabular(n,rows){
 return '<div class="scoreTable">'+rows.map(([a,b])=>'<div><span>'+txt(a)+'</span><b>'+txt(b)+'</b></div>').join('')+'</div>'
}
const bars=(rows)=>'<div class="adBars">'+rows.map(([t,v,a])=>btn(a||'',`<div class="spread"><span>${txt(t)}</span><b>${v}%</b></div><div class="adBar"><i style="width:${v}%"></i></div>`)).join('')+'</div>'
function supportRows(){
 const open=[...running(),...(liveSession.closed?[]:[liveSession])]
 const visible=r=>(!monitorFilter||[false,r.held||r.paused||paused,r.request,r.offline][monitorFilter])&&((r===liveSession?'David John':pupils[0])+' '+r.name+' '+(r.cls||'SS 3')).toLowerCase().includes(supportQuery.toLowerCase())
 const rows=open.filter(visible).map(r=>{
 const fixture=r===liveSession,n=fixture?'David John':pupils[0],k=fixture?'active':papers.indexOf(r)
 return btn('session:'+k,`<div class="spread">${avatar(n)}<span class="grow"><b>${txt(n)}</b><small>${txt(r.name)} · ${txt(r.cls||'SS 3')}</small></span>${adState(r.request?'Request':r.paused||paused?'Paused':r.offline?'Offline':'Writing',!held(r))}</div><div class="sittingInfo"><span>${icon('clock',16)}<b data-sessiontime="${k}">${timeText(remaining(r))}</b></span><span>${fixture?3:count(r)} answered</span><span>${r.warnings||0} warnings</span></div>`,'adSection adSitting')
 }).join('')
 return otherSittings(visible)+rows||blankState('activity','No matching sessions','Active students will appear here.')
}
setInterval(()=>{if(page!=='live'||!admin())return
 document.querySelectorAll('[data-sessiontime]').forEach(e=>{const s=e.dataset.sessiontime,r=s==='active'?liveSession:papers[+s];if(r)e.textContent=timeText(remaining(r))})
},1000)
const allCurrent=()=>[...running(),...(liveSession.closed?[]:[liveSession]),...[...neighbours.values()].flatMap(v=>v.rows)]
function adminSupport(){
 const all=allCurrent()
 return sub('Live support',`<div class="adBanner pulseBanner">${amLabel(paused?'Paused by school':'Online exams')}<h2>${quantity(all.length,'active sitting')}</h2><small>${all.filter(r=>r.held||r.paused||paused).length} paused · ${quantity(all.filter(r=>r.request).length,'request')}</small>${primary('allConfirm',paused?'Resume all':'Pause all',paused?'play':'pause','compact')}</div>`+adSearch('supportFind','Student, class or exam',supportQuery)+adminTabs('monitor',['All','Paused','Requests','Offline'],monitorFilter)+'<div id="sittings">'+supportRows()+'</div>'+subtitle('Recent scripts')+allScripts().slice(0,3).map(recordRow).join('')+gap+second('forceAll','Force submit all','stop'),'',circ('refreshLive','refresh','Refresh'))
}
let entryActive
function entryLiveAction(k,x,i){
 switch(k){
 case 'ceBegin':Object.assign(applicants[i],{end:Date.now()+applicants[i].paper.mins*60000,paused:false,live:true,warnings:0});close();go('ceLive');break
 case 'cePauseAll':case 'ceResumeAll':accessibleApplicants().filter(a=>a.live).forEach(a=>{a.paused=k==='cePauseAll';setPause(a,a.paused)});doneAdmin('Entrance sessions updated');break
 case 'ceSession':entryActive=applicants[i]
 sheet('entryControl',txt(entryActive.name),hintLine(timeText(remaining(entryActive))+' left · '+txt(entryActive.paper.name))+primary('ceHold',entryActive.paused?'Resume':'Pause',entryActive.paused?'play':'pause')+field('Minutes','ceMinutes',5,'','number')+gap+duo(second('ceTime:-1','Subtract','minus'),second('ceTime:1','Add','plus'))+cell('resetCeFlags','undo','Reset warnings')+cell('ceForce','stop','Force submit'));break
 case 'ceHold':entryActive.paused=!entryActive.paused;setPause(entryActive,entryActive.paused);doneAdmin('Session updated');break
 case 'ceTime':if(!validInt('ceMinutes',1,120)||remaining(entryActive)+i*60*Number(val('ceMinutes'))<=0){toast('Choose a valid duration.');break}
 entryActive.end+=i*60000*Number(val('ceMinutes'));doneAdmin('Time adjusted');break
 case 'resetCeFlags':entryActive.warnings=0;doneAdmin('Warnings reset');break
 case 'ceForceAll':case 'ceForce':confirmAdmin('Submit entrance papers?','Unanswered questions will receive zero marks.','submitEntrance:'+(k==='ceForceAll'?1:0),'Force submit','stop');break
 case 'submitEntrance':(i?accessibleApplicants().filter(a=>a.live):[entryActive]).forEach(a=>{a.live=false;a.score=0});doneAdmin('Entrance sitting submitted');break
 default:return false
 }
 return true
}
function recordRows(){
 const match=s=>s.toLowerCase().includes(recordQuery.toLowerCase())
 const open=page==='attempts'&&scoreFilter!==1?allCurrent().filter(r=>(recordClass==='All'||recordClass===(r.cls||'SS 3'))&&match(r.name+(r.cls||'SS 3')+(r===liveSession?'David John':pupils[0]))).map(r=>cell('go:live','clock',txt(r.name),txt(r===liveSession?'David John':pupils[0])+' · In progress')).join(''):''
 const rs=allScripts().filter(r=>(recordClass==='All'||recordClass===classOf(r))&&match(studentNameFor(r)+classOf(r)+r.name))
 const body=page==='attempts'?(scoreFilter===1?'':open)+(scoreFilter===2?'':rs.map(recordRow).join('')):rs.filter(r=>!scoreFilter||r.open===(scoreFilter===1)).map(recordRow).join('')
 return body||blankState('doc','No matching records','Try another name or class.')
}
function reportScreen(){
 const a=page==='attempts'
 return sub(a?'Exam attempts':'Results & grades',adminStats([allScripts().length,'Completed'],[a?liveCount():allScripts().filter(r=>r.open).length,a?'Writing':'Released'],[meanOf(allScripts())+'%','Average'])+gap+adSearch('recordFind','Student, class or exam',recordQuery)+adminTabs('scoreFilter',a?['All','Completed','In progress']:['All','Released','Held'],scoreFilter)+
 (a?cell('go:live','activity','Manage live sessions'):cell('go:releases','eye','Bulk release'))+'<div id="recordList">'+recordRows()+'</div>',duo(second('reportCSV','Export CSV','download'),second('recordsPrint','Print','print')),circ('chooseResultClass','filter','Class filter'))
}
function scorePanel(r){
 const score=percent(r)
 return sub('Student result',title(txt(r.name),txt(studentNameFor(r))+' · '+txt(classOf(r)))+`<div class="adMetric">${ring(score)}<div><h2>Grade ${txt(computedGrade(score))}</h2>${adState(r.open?'Released':'Withheld',r.open)}</div></div>`+
 tabular('',[['Correct',r.score+' / '+r.total],['Date',r.date],['Duration',r.elapsed!=null?timeText(r.elapsed):'–'],['Warnings',r.warnings||0]])+
 (r.qs?subtitle('Review answers')+r.qs.map((v,j)=>cell('adQuestion:'+j,r.ans[j]===v.k?'check-circle':'x-circle','Question '+(j+1),rich(v.t))).join(''):'')+gap+second('attemptReset','Reset attempt','undo'),primary('releaseOne',r.open?'Withhold result':'Release result',r.open?'eye-off':'eye'),circ('printResult','print','Print result'))
}
function analyticsScreen(){
 const cls=page==='classStats'?analyticsClass:'',rs=allScripts().filter(r=>!cls||classOf(r)===cls)
 const group=key=>[...new Set(rs.map(key))].map(n=>[n,meanOf(rs.filter(r=>key(r)===n))])
 const course=group(r=>r.name).sort((a,b)=>b[1]-a[1]),grades=[...new Set(rs.map(r=>computedGrade(percent(r))))]
 const classScores=group(classOf).map(([n,v])=>[n,v,'classStat:'+encodeURIComponent(n)])
 return sub(cls?txt(cls)+' analytics':'School analytics',`<div class="adBanner adChart">${amLabel('Average score')}<h2>${meanOf(rs)}%</h2><small>${quantity(rs.length,'script')} · ${txt(term)}</small>${chart(rs.slice(0,8).map(percent),[])}</div>`+
 adminStats([cls?rosterOf(cls).length:pupils.length,'Students'],[rs.filter(r=>percent(r)>=75).length,'Distinctions'],[rs.length?Math.round(rs.filter(r=>percent(r)>=50).length*100/rs.length)+'%':'–','Pass rate'])+
 (cls?'':subtitle('Class averages')+bars(classScores)+subtitle('Class pass rates')+bars(classScores.map(([n,v,a])=>[n,Math.round(100*rs.filter(r=>classOf(r)===n&&percent(r)>=50).length/rs.filter(r=>classOf(r)===n).length),a])))+
 subtitle('Grade distribution')+tabular('',grades.map(g=>[g,quantity(rs.filter(r=>computedGrade(percent(r))===g).length,'script')]))+
 subtitle('Subjects','go:subjects','Manage')+bars(course)+subtitle('Student ranking')+group(studentNameFor).sort((a,b)=>b[1]-a[1]).map(([n,avg],j)=>cell('rankStudent:'+pupils.indexOf(n),avatar(n),txt(n),avg<50?'Needs support':'Rank '+(j+1),tag(avg+'%'))).join(''),second('recordsPrint','Print report','print'))
}
function auditRows(q=''){
 return timeline.filter(v=>(!logRole||roles[logRole-1]===v.role)&&(v.by+v.text).toLowerCase().includes(q.toLowerCase())).map(v=>`<div class="adEvent">${icon('activity',17)}<div><b>${txt(v.text)}</b><small>${txt(v.by)} · ${v.role} · ${v.when}</small></div></div>`).join('')||note('No matching events.')
}
function warningRows(){
 const ls=incidents(),key=warningMode===1?'paper':'name'
 return (warningMode===2?ls.map((f,j)=>cell('clearFlag:'+j,'alert',txt(f.reason),txt(f.name+' · '+f.paper+' · '+f.time),icon('trash',17))).join(''):[...new Set(ls.map(f=>f[key]))].map(n=>cell('flagGroup:'+ls.findIndex(f=>f[key]===n),'flag',txt(n),quantity(ls.filter(f=>f[key]===n).length,'warning'))).join(''))||blankState('shield','No warning events','This record is clear.')
}
function usageScreen(){
 const days=[7,30,90][usagePeriod],n=timeline.length+days*13
 return sub('Usage insights',adminTabs('usageRange',['7 days','30 days','90 days'],usagePeriod)+banner(n+' actions','Last '+days+' days',amLabel('Platform adoption'))+
 adminStats([Math.round(n/7),'Sessions'],[days===7?3:1,'Unused tools'],[1,'Alert'])+subtitle('Most used')+bars([['Exam room',43,'nav:papers'],['Results',30,'go:reports'],['Copilot',18,'nav:copilot'],['Other',9]])+subtitle('Role share')+bars([['Students',63],['Teachers',25],['Admins',12]])+subtitle('Devices & sessions')+tabular('',[['Mobile', '72%'],['Desktop','28%'],['Portal','81%'],['Studio','19%'],['Peak hour · UTC','09:00']])+subtitle('Recommendations')+adminLinks([['go:live','wifi','Check connections','One session lost its heartbeat'],['go:delegates','grad','Delegate entrance work']]),second('recordsPrint','Print executive report','print'))
}
function releases(){
 const names=[...new Set([...allScripts(),...papers].map(r=>r.name))]
 return sub('Result release',title('Publish grades','Choose the papers whose scores students can see.')+subtitle('Examinations','pickScores','Select all')+names.map((n,i)=>{const set=allScripts().filter(r=>r.name===n);return check(txt(n)+'<small>'+set.filter(r=>r.open).length+' of '+set.length+' released</small>','releaseItem'+i)}).join(''),second('setGrades:0','Withhold','eye-off')+primary('setGrades:1','Release','eye'))
}
function recordsView(){
 switch(page){
 case 'reports':case 'attempts':return reportScreen()
 case 'report':return scorePanel(viewedScript||results[resultIdx])
 case 'analytics':case 'classStats':return analyticsScreen()
 case 'usage':return usageScreen()
 case 'logs':return sub('Activity log',adSearch('logFind','Search people or actions')+adminTabs('logRole',['All',...roles],logRole)+'<div id="auditRows">'+auditRows()+'</div>')
 case 'warnings':return sub('Exam warnings',adminStats([incidents().length,'Events'],[new Set(incidents().map(v=>v.name)).size,'Students'],[new Set(incidents().map(v=>v.paper)).size,'Papers'])+gap+adminTabs('warningMode',['Students','Exams','All events'],warningMode)+warningRows(),second('warnCsv','Export CSV','download')+second('clearAllFlags','Clear all','trash'))
 case 'releases':return releases()
 }
}
function recordsAction(k,x,i,el){
 const r=viewedScript
 switch(k){
 case 'go':if(['reports','attempts'].includes(x)){scoreFilter=0;recordClass='All';recordQuery=''}
 if(x==='live'){monitorFilter=0;supportQuery='';roomWire?.postMessage({type:'ask'})}return false
 case 'monitor':case 'session':case 'toggleAttempt':case 'minutes':case 'adjust':case 'resetWarnings':case 'forceAll':case 'forceOne':case 'forceNow':case 'refreshLive':return facultyAction(k,x,i,el)
 case 'allConfirm':confirmAdmin(paused?'Resume all exams?':'Pause all exams?',paused?'Individually paused sessions stay paused.':'Timers will freeze until you resume the school session.','pauseAll',paused?'Resume all':'Pause all',paused?'play':'pause');break
 case 'pauseAll':close();return false
 case 'scoreFilter':scoreFilter=i;repaint();break
 case 'chooseResultClass':sheet('classes','Filter results',['All',...classes].map((c,j)=>cell('resultClass:'+j,'grad',txt(c))).join(''));break
 case 'resultClass':recordClass=['All',...classes][i];close();repaint();break
 case 'report':case 'viewScript':viewedScript=k==='report'?results[i]:allScripts()[i];go('report');break
 case 'adQuestion':sheet('answer','Question '+(i+1),inspect(r.qs[i])+note(rich(r.qs[i].o[r.ans[i]]||'Blank'),'Student answer'));break
 case 'releaseOne':confirmAdmin(r.open?'Withhold result?':'Release result?',txt(studentNameFor(r)+' · '+r.name),'confirmRelease','Confirm','eye');break
 case 'confirmRelease':r.open=!r.open;doneAdmin(r.open?'Grade released':'Grade withheld');break
 case 'attemptReset':confirmAdmin('Reset attempt?','This deletes this submission. A new attempt is possible if the paper is live.','removeAttempt','Reset','undo');break
 case 'removeAttempt':{const list=results.includes(r)?results:extraResults;list.splice(list.indexOf(r),1);if(r.paper&&r.paper.ans===r.ans)clearAttempt(r.paper);resultIdx=0;doneAdmin('Attempt reset','back');break}
 case 'recordsPrint':case 'printResult':printable($('.top h3').textContent,$('.scroll').innerHTML);break
 case 'reportCSV':downloadFile('results.csv',['Student,Class,Exam,Correct,Total,Grade',...allScripts().map(v=>[studentNameFor(v),classOf(v),v.name,v.score,v.total,computedGrade(percent(v))].map(csvField).join(','))].join('\n'),'text/csv');break
 case 'classStat':analyticsClass=decodeURIComponent(x);go('classStats');break
 case 'rankStudent':if(i>=0){directoryTab=0;personRef=pupils[i];go('member')}break
 case 'usageRange':usagePeriod=i;render('tab');break
 case 'logRole':logRole=i;repaint();break
 case 'warningMode':warningMode=i;repaint();break
 case 'flagGroup':{const key=warningMode===1?'paper':'name',n=flagsLog[i][key];sheet('groupWarnings',txt(n),flagsLog.map((f,j)=>f[key]===n?cell('clearFlag:'+j,'alert',txt(f.reason),txt(f.paper+' · '+f.name)):'' ).join('')+gap+second('clearGroup:'+i,'Clear group','trash'));break}
 case 'clearGroup':case 'clearFlag':case 'clearAllFlags':confirmAdmin('Clear warning history?','The selected events will be removed.','purge:'+k+'-'+i,'Clear','trash');break
 case 'purge':{const [op,num]=x.split('-'),key=warningMode===1?'paper':'name'
 if(op==='clearAllFlags')flagsLog=[]
 else if(op==='clearGroup')flagsLog=flagsLog.filter(f=>f[key]!==flagsLog[num][key])
 else flagsLog.splice(+num,1)
 doneAdmin('Warnings cleared');break}
 case 'warnCsv':downloadFile('warnings.csv',['Student,Paper,Reason,Time',...flagsLog.map(f=>Object.values(f).map(csvField).join(','))].join('\n'),'text/csv');break
 case 'pickScores':document.querySelectorAll('[id^=releaseItem]').forEach(t=>t.checked=true);break
 case 'setGrades':{
 const names=[...new Set([...allScripts(),...papers].map(r=>r.name))].filter((_,j)=>saveField('releaseItem'+j))
 if(!names.length){toast('Select a paper first.');break}
 confirmAdmin(i?'Release results?':'Withhold results?',txt(names.join(', ')),'applyRelease:'+i,i?'Release':'Withhold','eye');break}
 case 'applyRelease':{
 const names=[...new Set([...allScripts(),...papers].map(r=>r.name))].filter((_,j)=>saveField('releaseItem'+j))
 allScripts().filter(r=>names.includes(r.name)).forEach(r=>r.open=!!i);papers.filter(p=>names.includes(p.name)).forEach(p=>p.release=!!i);doneAdmin('Visibility updated');break}
 default:return false
 }
 return true
}
document.addEventListener('input',({target:t})=>{
 if(t.id==='logFind')$('#auditRows').innerHTML=auditRows(t.value)
 if(t.id==='recordFind'){recordQuery=t.value;$('#recordList').innerHTML=recordRows()}
 if(t.id==='supportFind'){supportQuery=t.value;$('#sittings').innerHTML=supportRows()}
})
