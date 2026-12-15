let deskStatus=0,deskClass='All classes',deskQuery='',bulk=false,markedPapers=new Set(),bulkList=[],trial=0,trialKey=-1
const statuses=['All','Live','Inactive','Deactivated']
function resetDesk(){deskStatus=0;deskClass='All classes';deskQuery='';bulk=false;markedPapers.clear()}
function stampPapers(){
 papers.forEach((p,j)=>{
 p.subject ||= p.jamb?'JAMB':/math/i.test(p.name)?'Mathematics':'Biology'
 p.owner ||= teachers[j===2?1:0]||teachers[0]
 p.team ||= []
 })
}
const statusIndex=p=>p.blocked?3:p.live?1:2
function adPaperStatus(p){return adState(statuses[statusIndex(p)],p.live&&!p.blocked)}
function adminPaperRow(p){
 const n=papers.indexOf(p),pick=bulk&&page==='papers'
 return btn((pick?'markPaper:':'paper:')+n,`<span class="adSheetIcon ${pick&&markedPapers.has(p)?'picked':''}">${icon(pick?(markedPapers.has(p)?'check':'grid'):p.jamb?'layers':'doc',20)}</span><span class="grow"><b>${txt(p.name)}</b><small>${txt(p.cls)} · ${txt(p.owner||teachers[0])}</small><small>${quantity(listing(p).length,'question')} · ${p.mins} min</small></span>${adPaperStatus(p)}`,'adPaper')
}
function deskPapers(){
 const q=deskQuery.toLowerCase()
 return papers.filter(p=>(!deskStatus||statusIndex(p)===deskStatus)&&(deskClass==='All classes'||p.cls===deskClass)&&[p.name,p.cls,p.subject,p.owner].join(' ').toLowerCase().includes(q))
}
function rowsPapers(){return deskPapers().map(adminPaperRow).join('')||blankState('doc','No papers here','Try another class or status.')}
function adminPapers(){
 stampPapers()
 const top=`<div class="top pageHead"><div class="grow"><h1>Papers</h1><p>${quantity(papers.length,'exam')} · ${activePapers().length} live</p></div>${link('bulk',bulk?'Done':'Select')}${circ('paperFilter','filter','Filter by class')}</div>`
 return frame(top,adSearch('deskQuery','Exam, subject, teacher or class',deskQuery)+adminTabs('deskStatus',statuses,deskStatus)+(deskClass==='All classes'?'':chip('clearDeskClass',txt(deskClass)+' ×',true))+
 (!bulk?btn('go:entrance',icon('grad',24)+'<span class="grow"><b>Common Entrance</b><small>Exams & admissions</small></span>'+icon('arrow-up-right',18),'adStrip inverse'):'')+
 (bulk?subtitle(markedPapers.size+' selected','markAll','Select visible'):'')+'<div id="paperRows">'+rowsPapers()+'</div>'+subtitle('Exam records')+adminLinks([['go:attempts','clock','All attempts'],['go:live','activity','Live support'],['go:releases','eye','Release results']]),bulk?foot(primary('bulkMenu','Manage selected ('+markedPapers.size+')','sliders')):nav())
}
function inspector(p){
 const rs=allScripts().filter(r=>r.paper===p||(!r.paper&&r.name===p.name))
 return sub('Exam details',banner(txt(p.name),txt(p.cls)+' · '+txt(p.track||'General'),adPaperStatus(p))+adminStats([listing(p).length,'Questions'],[p.mins,'Minutes'],[rs.length,'Completed','go:attempts'])+
 actionGrid([['paperRead','book','Preview'],['tryPaper','play','Test run'],['printPaper','print','Print'],['adExport','download','JSON']])+
 subtitle('Teaching team')+adminLinks([['go:sharing',avatar(p.owner),txt(p.owner),'Owner · '+quantity(p.team.length,'collaborator')]])+
 subtitle('Performance')+(rs.length?adminStats([meanOf(rs)+'%','Average'],[Math.round(rs.filter(r=>percent(r)>=50).length/rs.length*100)+'%','Pass rate'])+rs.map(recordRow).join(''):hintLine('No completed attempts yet.'))+
 subtitle('Management')+adminLinks([['go:live','activity','Live support'],['examRules','sliders','Exam rules',p.release?'Immediate results':'Results withheld'],...(p.blocked?[]:[['paperOp:archive','ban','Deactivate exam']]),['paperOp:remove','trash','Delete exam']])+(p.blocked?note(txt(p.blocked),'Deactivation note'):''),
 primary('paperOp:'+(p.blocked?'restore':p.live?'stop':'start'),p.blocked?'Restore exam':p.live?'Stop exam':'Start exam',p.blocked?'undo':p.live?'pause':'play'))
}
function banner(t,s,tagline=''){return `<div class="adBanner">${tagline}<h2>${t}</h2><small>${s}</small></div>`}
function sharing(p){
 const pool=teachers.filter(n=>n!==p.owner)
 return sub('Ownership',banner(txt(p.name),'Owned by '+txt(p.owner))+subtitle('Transfer ownership')+(pool.length?select('New owner','takeOwner',pool)+check('Keep current owner as co-teacher','keepOwner',true)+gap+second('transfer','Transfer ownership','arrow-right'):note('Add another teacher to transfer ownership.'))+
 subtitle('Collaborators')+p.team.map((v,j)=>cell('unshare:'+j,avatar(v.name),txt(v.name),v.level,icon('x'))).join('')+(pool.length?adminPair(select('Teacher','teamPick',pool),select('Access','teamRight',['Co-teacher','Editor','Viewer']))+gap+second('share','Save access','plus'):''))
}
function assignOwner(p,name,keep){
 if(keep&&!p.team.some(v=>v.name===p.owner))p.team.push({name:p.owner,level:'Co-teacher'})
 p.owner=name;p.team=p.team.filter(v=>v.name!==name)
}
const ops={start:'Start',stop:'Stop',archive:'Deactivate',restore:'Restore',remove:'Delete'}
function reviewOps(op,items){
 bulkList=items.filter(p=>papers.includes(p)&&({start:!p.live&&!p.blocked,stop:p.live,archive:!p.blocked,restore:p.blocked,remove:true})[op])
 if(!bulkList.length)return toast('No eligible exams for this action.')
 if(op==='start'&&bulkList.some(p=>!studentSetForStart(p).length))return toast('One of the papers has no active questions.')
 if(op==='remove'&&bulkList.some(p=>p.live))return toast('Stop live exams before deleting.')
 if(op!=='start'&&bulkList.some(p=>sittingsFor(p)))return sheet('activeExam','Exam in progress',note('Finish active attempts before changing this exam.')+gap+primary('go:live','Open live support','activity')+gap+second('close','Cancel'))
 const what=bulkList.length===1?'this exam':quantity(bulkList.length,'exam')
 const noteText={start:access[0]&&access[2]?'Eligible students can start immediately.':'Student sign-in is paused. Restore it under Manage access.',stop:'Students will no longer be able to start.',archive:'Students will lose access until you restore and start this paper.',restore:'Restored papers stay inactive until started.',remove:'This removes the paper and its questions. This cannot be undone.'}
 sheet('adConfirm',ops[op]+' '+what+'?',bulkList.map(p=>cell('',p.jamb?'layers':'doc',txt(p.name),txt(p.cls)+' · '+p.mins+' min · '+quantity(studentSetForStart(p).length,'question'))).join('')+(op==='start'&&bulkList.length===1?tabular('',[['Calculator',bulkList[0].calculator||(bulkList[0].calc?'Simple':'None')],['Results',bulkList[0].release?'Immediate':'Withheld'],['Warning limit',bulkList[0].warningLimit||schoolRules.limit]]):'')+hintLine(noteText[op])+(op==='archive'?field('Audit note','blockReason','','Why is this being deactivated?')+gap:'')+primary('doOp:'+op,ops[op]+' '+(bulkList.length===1?'exam':'exams'),({start:'play',stop:'pause',archive:'ban',restore:'undo',remove:'trash'})[op])+gap+second('close','Cancel'))
}
function studentSetForStart(p){return p.parts?assemble(p,true):listing(p)}
const sittingsFor=p=>(!liveSession.closed&&liveSession.name===p.name)||running().includes(p)||[...neighbours.values()].some(n=>n.rows.some(r=>r.name===p.name))
function clearAttempt(p){
 if(!p)return
 if(p.original){p.qs=p.original;delete p.original}
 for(const key of ['ans','done','uid','end','since','flags','paused','warnings','request','warned','added','calcState','idx'])delete p[key]
 if(featured===p)featured=null
 broadcastSittings()
}
function runOps(op){
 if(op==='archive'&&!val('blockReason'))return toast('Enter the audit note first.')
 if(op!=='start'&&bulkList.some(sittingsFor))return toast('There is an active attempt.')
 const selected=exam()
 bulkList.forEach(p=>{
 if(op==='start'){if(p.done)clearAttempt(p);p.live=true;p.publishedAt=Date.now();p.ended=false}
 else if(op==='remove')papers.splice(papers.indexOf(p),1)
 else{p.live=false;p.ended=true;if(op==='archive')p.blocked=val('blockReason');if(op==='restore')p.blocked=''}
 })
 current=Math.max(0,papers.indexOf(selected))
 const msg=({start:'Started',stop:'Stopped',remove:'Deleted',archive:'Deactivated',restore:'Restored'})[op]+' · '+bulkList.map(p=>p.name).join(', ')+(op==='archive'?' · '+val('blockReason'):'')
 resetDesk();doneAdmin(msg,op==='remove'?'papers':'stay')
}
function readerExam(p,tryIt){
 const rows=listing(p)
 if(!rows.length)return sub('Preview',blankState('doc','Empty paper','The teacher hasn’t added questions yet.'))
 const v=unpack(p,rows[trial])
 return sub(tryIt?'Test run':'Preview',amLabel(txt(v.section||p.name))+subtitle('Question '+(trial+1)+' of '+rows.length)+(tryIt?((v.p?note(rich(v.p),'Passage'):'')+(v.pic?'<div class="reader"><img src="'+picture(v.pic)+'" alt="Figure"></div>':'')+'<h3>'+rich(v.t)+'</h3>'+v.o.map((o,j)=>btn('tryAnswer:'+j,'<b>'+'ABCD'[j]+'</b>'+rich(o),'option '+(trialKey===j?'on':''))).join('')+(trialKey<0?'':note(trialKey===v.k?'Correct':'Correct answer · '+'ABCD'[v.k]))):inspect(v)),(trial?circ('turnPage:-1','chevron-left','Previous question'):'')+(trial===rows.length-1?primary('back','Done','check'):primary('turnPage:1','Next question')))
}
function oversightView(){
 stampPapers()
 const p=exam()
 switch(page){
 case 'papers':return adminPapers()
 case 'paper':return p?inspector(p):adminPapers()
 case 'sharing':return sharing(p)
 case 'readerExam':case 'testRun':return readerExam(p,page==='testRun')
 case 'live':return adminSupport()
 }
}
function oversightAction(k,x,i){
 const p=exam()
 switch(k){
 case 'paper':stampPapers();if(!papers[i]){toast('This paper is unavailable.');break}return false
 case 'deskStatus':deskStatus=i;repaint();break
 case 'paperFilter':sheet('choose','Filter by class',['All classes',...classes].map((c,j)=>cell('deskClass:'+j,'grad',txt(c),'',c===deskClass?icon('check'):icon('chevron-right'))).join(''));break
 case 'deskClass':case 'clearDeskClass':deskClass=k==='clearDeskClass'?'All classes':['All classes',...classes][i];close();repaint();break
 case 'bulk':bulk=!bulk;markedPapers.clear();repaint();break
 case 'markAll':deskPapers().forEach(p=>markedPapers.add(p));repaint();break
 case 'markPaper':markedPapers.has(papers[i])?markedPapers.delete(papers[i]):markedPapers.add(papers[i]);repaint();break
 case 'bulkMenu':if(!markedPapers.size){toast('Select at least one paper.');break}
 sheet('ops','Manage papers',Object.entries(ops).map(([k,v])=>cell('bulkOp:'+k,'doc',v+' selected')).join(''));break
 case 'paperOp':case 'bulkOp':reviewOps(x,k==='paperOp'?[p]:[...markedPapers]);break
 case 'doOp':runOps(x);break
 case 'paperRead':case 'tryPaper':trial=0;trialKey=-1;go(k==='paperRead'?'readerExam':'testRun');break
 case 'tryAnswer':trialKey=i;repaint();break
 case 'turnPage':trial+=i;trialKey=-1;render(i<0?'back':'next');break
 case 'printPaper':printable(p.name,listing(p).map((v,j)=>'<h3>'+(j+1)+'. '+rich(v.t)+'</h3>'+rich(unpack(p,v).p)+v.o.map((o,k)=>'<p>'+'ABCD'[k]+'. '+rich(o)+'</p>').join('')).join(''));break
 case 'adExport':desktopExport(p.parts?p:setupPaper({...p,qs:listing(p)})).catch(()=>toast('Unable to export'));break
 case 'examRules':sheet('rules','Exam rules',field('Minutes','adminTime',p.mins,'','number')+select('Calculator','adminCalc',['None','Simple','Scientific'],p.calculator||(p.calc?'Simple':'None'))+field('Warning limit','adminWarn',p.warningLimit||schoolRules.limit,'','number')+check('Release scores on submission','adminRelease',p.release)+gap+(p.live?note('Stop this exam before changing its rules.'):primary('ruleSave','Save rules','check')));break
 case 'ruleSave':if(p.live||!validInt('adminTime',1,600)||!validInt('adminWarn',1,100)){toast('Check the duration and warning limit.');break}
 Object.assign(p,{mins:+val('adminTime'),warningLimit:+val('adminWarn'),calculator:val('adminCalc'),calc:val('adminCalc')!=='None',release:saveField('adminRelease')});doneAdmin('Exam rules saved');break
 case 'transfer':confirmAdmin('Transfer paper?',txt(val('takeOwner'))+' will own '+txt(p.name)+'.','transferNow','Transfer','arrow-right');break
 case 'transferNow':assignOwner(p,val('takeOwner'),saveField('keepOwner'));doneAdmin('Paper transferred');break
 case 'share':p.team=p.team.filter(v=>v.name!==val('teamPick'));p.team.push({name:val('teamPick'),level:val('teamRight')});doneAdmin('Access saved');break
 case 'unshare':p.team.splice(i,1);doneAdmin('Collaborator removed');break
 default:return false
 }
 return true
}
document.addEventListener('input',({target:t})=>{
 if(t.id==='deskQuery'){deskQuery=t.value;$('#paperRows').innerHTML=rowsPapers()}
})
