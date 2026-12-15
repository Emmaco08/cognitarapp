function practiceSet(){
 const extra=[
 [q('Which word is the opposite of “scarce”?','Rare|Limited|Abundant|Costly',2),q('Choose the correct word. The books ___ on the shelf.','is|are|was|has',1)],
 [biology[2],biology[4]],
 [q('Which element has atomic number 6?','Helium|Carbon|Oxygen|Nitrogen',1),q('What is the pH of pure water at 25 °C?','1|5|7|14',2)],
 [q('A cyclist travels 100 m in 20 s. What is the average speed?','5 m/s|10 m/s|20 m/s|50 m/s',0),q('Which quantity is measured in joules?','Force|Power|Pressure|Energy',3)]
 ]
 return jambQs.flatMap((v,i)=>[v,...extra[i]].map(item=>({...item,section:v.section})))
}
function groups(p){
 const groups=new Map()
 p.qs.forEach((v,j)=>{
 const name=v.section||'General'
 if(!groups.has(name))groups.set(name,{name,ids:[],answered:0})
 const g=groups.get(name);g.ids.push(j);if(p.ans?.[j]!=null)g.answered++
 })
 return [...groups.values()]
}
const marked=p=>p.qs.map((v,j)=>j).filter(j=>p.flags?.[j])
const blanks=p=>p.qs.map((v,j)=>j).filter(j=>p.ans?.[j]==null)
const held=p=>!!(paused||p.paused)
const quantity=(n,s)=>n+' '+s+(n===1?'':'s')
function studentScreen(){
 const e=exam(),r=results[resultIdx]
 switch(page){
 case 'exams':return myExams()
 case 'results':return transcript()
 case 'summary':return standing()
 case 'brief':return briefing(e)
 case 'sit':return held(e)?pauseView(e):sitting(e)
 case 'finished':return receipt(r)
 case 'score':return scoreSlip(r)
 }
}
function startExam(){
 const p=exam()
 if(!$('#agree').checked)return toast('Read and accept the instructions first.')
 if(p.done||!p.live)return go('exams','','root')
 if(!p.ans){
 if(held(p))return toast('This exam is paused. Please wait for your invigilator.')
 if(p.parts){const picked=assemble(p);if(!picked.length)return toast("No active questions.");p.original=p.qs;p.qs=picked}
 p.ans={};p.flags={};p.end=Date.now()+60000*p.mins;p.idx=0;p.qs=p.qs.map(x=>({...x}));p.uid=crypto.randomUUID?.()||Date.now().toString(36)
 }
 featured=p;qi=p.idx;reader=0;go('sit','','root');broadcastSittings()
}
function subjectStrip(p){
 const list=groups(p)
 if(list.length===1&&!p.qs[0].section)return ''
 return `<div class="subjects">${list.map(({name,ids,answered},i)=>{
 const on=ids.includes(qi)
 return btn('subject:'+i,`<b>${txt(name)}</b><span>${answered}/${ids.length}</span>`,on?'on':'',name+', '+answered+' of '+ids.length+' answered','aria-pressed="'+on+'"')
 }).join('')}</div>`
}
function watch(p){
 const time=remaining(p)
 return `<div class="watch ${time<=60?'lastMinute':''}" aria-label="Time remaining"><svg width="20" height="22" viewBox="0 0 24 26" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="15" r="9"/><path d="M9 2h6M12 2v3M19 8l2-2"/><path class="needle" d="M12 15V9"/></svg><strong class="ticks" role="timer">${timeText(time)}</strong></div>`
}
function sitting(p){
 const v=p.qs[qi],ref=v.pic||v.p
 const top=`<div class="examHead">${circ('sheet:leave','chevron-left','Leave exam')}${watch(p)}${btn('sheet:submit','Submit','doneBtn')}</div>`
 const main=`<div class="paperBar"><b>${txt(p.name)}</b><small id="answered">${count(p)}/${p.qs.length} answered</small></div>
 ${subjectStrip(p)}
 <div class="questionLine"><span>Question <b>${qi+1}</b> of ${p.qs.length}</span>${btn('flag',icon('flag',16)+(p.flags[qi]?'Flagged':'Flag'),'flagIt '+(p.flags[qi]?'on':''),'','aria-pressed="'+!!p.flags[qi]+'"')}</div>
 ${ref?`<div class="refbox"><div class="spread">${v.pic&&v.p?tabs('reader',['Passage','Figure'],reader):'<b>'+(v.p?'Passage':'Figure')+'</b>'}${link('sheet:read','Expand','external')}</div><div class="reader">${reference(v)}</div></div>`:''}
 ${v.instruction?note(rich(v.instruction),txt(v.groupLabel||'Instructions')):''}<h2 class="stem">${rich(v.t)}</h2>
 <div class="choices">${choices(p)}</div>
 <div class="saveLine" role="status">${icon('check-circle',14)}${count(p)?'Answers saved':'Answers save automatically'}</div>`
 const last=qi===p.qs.length-1
 const dock=`<div class="foot examDock">${btn('prev',icon('chevron-left'),'circle','Previous question',qi?'':'disabled')}${circ('sheet:map','grid','Question map')}${p.calc?circ('sheet:calc','calculator','Calculator'):''}${primary(last?'sheet:submit':'next',last?'Review':'Next')}</div>`
 return frame(top,main,dock,'sitting')
}
function choices(p){
 return p.qs[qi].o.map((o,i)=>{
 const on=p.ans[qi]===i
 return btn('answer:'+i,`<span class="tiny">${'ABCDEF'[i]}</span><span class="grow">${rich(o)}</span>`,'option '+(on?'on':''),'','aria-pressed="'+on+'"')
 }).join('')
}
function recordChoice(){
 const p=exam()
 const focusInChoices=$('.choices').contains(document.activeElement)
 $('.choices').innerHTML=choices(p)
 if(focusInChoices)$('.option.on')?.focus({preventScroll:true})
 $('#answered').textContent=count(p)+'/'+p.qs.length+' answered'
 const currentGroup=groups(p).find(g=>g.ids.includes(qi))
 const number=$('.subjects .on span')
 if(number){number.textContent=currentGroup.answered+'/'+currentGroup.ids.length;motion(number,[{transform:'translateY(4px)',opacity:.1},{transform:'none',opacity:1}],300)}
 $('.saveLine').innerHTML=icon('check-circle',14)+'Answers saved'
 motion($('.saveLine .ic'),[{transform:'scale(.3)'},{transform:'scale(1.25)'},{transform:'none'}],400)
 broadcastSittings()
}
let mapMode=0
function mapContent(p){
 const list=groups(p)
 const visible=j=>mapMode===1?p.ans[j]==null:mapMode===2?p.flags[j]:true
 return tabs('mapFilter',['All '+p.qs.length,'Blank '+blanks(p).length,'Flagged '+marked(p).length],mapMode)+
 '<div class="mapBody">'+(list.map(({name,ids,answered})=>{
 const rows=ids.filter(visible)
 if(!rows.length)return ''
 return `<div class="spread"><b>${list.length===1?txt(p.name):txt(name)}</b><small>${answered}/${ids.length} answered</small></div><div class="matrix">${rows.map(j=>btn('jump:'+j,(j+1)+(p.flags[j]?icon('flag',11):''),'square '+(j===qi?'current ':'')+(p.ans[j]!=null?'on':''),'Question '+(j+1)+(p.ans[j]!=null?', answered':', blank')+(p.flags[j]?', flagged':''))).join('')}</div>`
 }).join('')||note(mapMode===1?'Every question has an answer.':'No questions flagged.'))+'</div>'+primary('sheet:submit','Review submission')
}
function submitSheet(p){
 const open=blanks(p),flags=marked(p)
 const heading=open.length?'Ready to submit?':'Submit this paper?'
 const rows=groups(p).map(({name,ids,answered})=>btn('jump:'+(ids.find(id=>p.ans[id]==null)??ids[0]),`<span class="statusDot">${answered===ids.length?icon('check-circle',18):icon('doc',17)}</span><b>${txt(p.qs[ids[0]].section?name:p.name)}</b><span class="num">${answered}/${ids.length}</span>${icon('chevron-right',15)}`,'checkRow')).join('')
 sheet('submit',heading,`<div class="reviewPaper"><span class="micro">${txt(p.name)}</span><h2>${count(p)} <i>of ${p.qs.length}</i></h2><p>${open.length?quantity(open.length,'question')+' unanswered':'All questions answered'}</p>
 <div class="checkActions">${btn('mapFilter:1',icon('doc',16)+open.length+' blank')}${btn('mapFilter:2',icon('flag',16)+flags.length+' flagged')}</div></div>
 ${groups(p).length>1?'<div class="checkList">'+rows+'</div>':''}
 <p class="irreversible">You can’t change your answers after submission.</p>
 ${primary('submit','Submit paper','check')}${btn('sheet:map',icon('grid',17)+'Review questions','flatAction')}`)
}
function studentSheet(k){
 const e=exam(),v=task()
 if(k==='read'){sheet(k,reader||!v.p?'Figure':'Passage',`<div class="reader open"><div id="zoom">${reference(v)}</div></div><div class="zoomTools">${circ('zoom:-1','minus','Zoom out')}${link('zoom:0','100%')}${circ('zoom:1','plus','Zoom in')}${second('close','Done')}</div>`);magnify=1}
 if(k==='leave')sheet(k,'Leave exam?',`<div class="leaveTime">${watch(e)}<p>Time will keep running. Your answers are saved. Resume from My exams before time runs out.</p></div>`+primary('close','Keep working','arrow')+btn('nav:home','Return home','flatAction'))
 if(k==='map'){mapMode=0;sheet(k,'Question map',mapContent(e))}
 if(k==='submit')submitSheet(e)
 if(k==='calc')calculator()
}
function finish(e,timeout=false,forced=false){
 if(e.done||(!forced&&held(e)))return
 e.done=true
 const elapsed=Math.max(0,60*e.mins+(e.added||0)-remaining(e))
 results.unshift({paper:e,cls:e.cls,name:e.name,date:'Today',score:e.qs.reduce((s,v,i)=>s+(e.ans[i]===v.k?1:0),0),total:e.qs.length,qs:e.qs,ans:e.ans,open:e.release,elapsed,timeout,forced,stamp:new Date().toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'})})
 change(e.name+' submitted by '+profiles[0][0])
 if(featured===e)featured=null
 broadcastSittings()
 if(student()&&['sit','brief'].includes(page)&&e===exam()){
 resultIdx=0;go('finished','','root')
 }else{
 resultIdx++
 if(['exams','home','results','reports'].includes(page))repaint()
 if(student()&&timeout)toast(e.name+' submitted automatically.')
 }
}
function studentAction(a,x,i,el){
 if(!student())return false
 const p=exam()
 if(a==='restore')return false
 if(page==='sit'){
 if(!held(p)&&!remaining(p)){finish(p,true);return true}
 if(a==='requestResume'&&p.paused){p.request=true;broadcastSittings();repaint();return true}
 if(held(p)&&!(a==='nav'&&x==='home'))return true
 }
 switch(a){
 case 'subject':{
 const g=groups(p)[i];if(g.ids.includes(qi))break
 shiftQuestion(g.ids.find(j=>p.ans[j]==null)??g.ids[0]);break}
 case 'mapFilter':mapMode=i;sheet('map','Question map',mapContent(p));break
 case 'schoolCard':sheet('schoolInfo','My school',profileGroup(cell('','grad',txt(schoolName),'School ID · '+code)+cell('','book',txt(profiles[0][1]),term))+primary('close','Done','check'));break
 case 'review':{
 const r=results[resultIdx],v=r.qs[i],correct=r.ans[i]===v.k
 sheet('review','Question '+(i+1),`<h3>${rich(v.t)}</h3>`+(v.p?note(rich(v.p),'Passage'):'')+(v.pic?`<div class="reader"><img src="${picture(v.pic)}" alt="Question figure"></div>`:'')+note(rich(v.o[r.ans[i]]||'No answer'),'Your answer')+(correct?'':note(rich(v.o[v.k]),'Correct answer'))+(v.why?note(rich(v.why),'Explanation'):'')+primary('close','Done','check'));break}
 default:return false
 }
 return true
}
