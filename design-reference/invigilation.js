// Same-browser coordination for the fictional invigilator and student sessions.
const neighbours=new Map()
let roomWire
try{roomWire=new BroadcastChannel('ct-design-sittings-v6')}catch{}
const tabId=crypto.randomUUID?.()||Math.random().toString(36)
function broadcastSittings(){
 roomWire?.postMessage({type:'roster',tabId,rows:running().map(e=>({uid:e.uid,request:e.request,warnings:e.warnings,offline:e.offline,name:e.name,n:count(e),total:e.qs.length,paused:!!e.paused,held:held(e),seconds:remaining(e)}))})
}
function sendControl(command,value,uid){
 roomWire?.postMessage({type:'control',command,value,uid})
}
function otherSittings(filter=()=>true){
 return [...neighbours.values()].flatMap(info=>info.rows).filter(filter).map(r=>cell('remote:'+r.uid,avatar(profiles[0][0]),txt(profiles[0][0]),txt(r.name)+' · '+r.n+'/'+r.total+' answered',tag(r.request?'Resume?':r.offline?'Offline':r.held?'Paused':'Live'))).join('')
}
function remoteAction(action,id){
 if(student()||!['remote','remotePause','remoteResume','remoteAdd'].includes(action))return false
 const r=[...neighbours.values()].flatMap(info=>info.rows).find(r=>r.uid===id)
 if(!r){close();toast('This session has ended.');return true}
 if(action==='remote'&&(teacher()||admin()))return remoteControls(r)
 if(action==='remote'){
 sheet('session',txt(profiles[0][0]),note(txt(r.name)+' · '+(r.held?'Paused':timeText(r.seconds)+' remaining'))+primary((r.paused?'remoteResume:':'remotePause:')+id,r.paused?'Resume student':'Pause student',r.paused?'play':'pause')+gap+second('remoteAdd:'+id,'Add 5 minutes','clock'))
 }else{
 if(action==='remoteAdd')sendControl('add',300,id)
 else sendControl('pause',action==='remotePause',id)
 close();toast(action==='remoteAdd'?'5 minutes added':action==='remotePause'?'Student paused':'Student resumed')
 }
 return true
}
if(roomWire)roomWire.onmessage=({data})=>{
 if(data.type==='ask'){broadcastSittings();return}
 if(data.type==='roster'){
 const changed=JSON.stringify(data.rows.map(v=>[v.uid,v.n,v.held,v.request,v.offline]))!==neighbours.get(data.tabId)?.status
 neighbours.set(data.tabId,{rows:data.rows,when:Date.now(),status:JSON.stringify(data.rows.map(v=>[v.uid,v.n,v.held,v.request,v.offline]))})
 if(changed&&page==='live'&&!popup)repaint()
 return
 }
 if(data.type!=='control'||!running().length)return
 const all=data.command==='all'||data.command==='forceAll'
 if(all)paused=data.command==='all'&&!!data.value
 for(const e of running()){
 if(!all&&e.uid!==data.uid)continue
 if(data.command==='force'||data.command==='forceAll'){e.paused=false;setPause(e,false);finish(e,false,true)}
 else if(data.command==='reset'){e.warnings=0;signal('Warnings reset','Your invigilator cleared the warnings.','shield')}
 else if(data.command==='add')grantTime(e,Number(data.value)||300)
 else{
 if(!all){e.paused=!!data.value;e.request=false}
 setPause(e,held(e))
 if(e===exam()&&page==='sit'){
 close();render('tab')
 if(!held(e))signal('Exam resumed','Your timer is running again.','play')
 }else if(['brief','home','exams','live'].includes(page))repaint()
 }
 }
 broadcastSittings()
}
if(roomWire){
 roomWire.postMessage({type:'ask'})
 window.addEventListener('pagehide',()=>roomWire.postMessage({type:'roster',tabId,rows:[]}))
 setInterval(()=>{
 if(running().length)broadcastSittings()
 for(const [id,v] of neighbours)if(Date.now()-v.when>40000){
 neighbours.delete(id)
 if(page==='live'&&!popup)repaint()
 }
 },5000)
}
function signal(heading,detail,ic){
 const bar=$('#notice')
 clearTimeout(noticeTimeout)
 bar.innerHTML=`<span>${icon(ic,20)}</span><div><b>${heading}</b><small>${detail}</small></div>`
 bar.className='show examNotice';bar.style.pointerEvents='none'
 noticeTimeout=setTimeout(()=>{bar.className=''},3400)
}
function grantTime(e,seconds){
 e.added=(e.added||0)+seconds;e.end+=seconds*1000
 if(page==='sit'&&e===exam()){
 tick()
 signal(Math.abs(seconds/60)+' min '+(seconds>0?'added':'removed'),timeText(remaining(e))+' remaining','clock')
 motion($('.watch'),[{transform:'scale(1.14)'},{transform:'none'}],540)
 if(held(e))repaint()
 }
}
function pauseView(e){
 return frame(`<div class="top">${circ('nav:home','chevron-left','Return home')}<h3>${txt(e.name)}</h3><span style="width:42px"></span></div>`,`<div class="holdCenter" role="status">
 <div class="pauseArt">${Array.from({length:14},(_,j)=>'<i style="--j:'+j+'"></i>').join('')}<span>${icon('pause',36)}</span></div>
 <h1>Exam <i>paused.</i></h1><p>Your invigilator paused this exam. Your answers are saved and your timer has stopped.</p>
 <div class="freeze"><strong id="timer">${timeText(remaining(e))}</strong><small>Time remaining</small></div>
 ${e.paused&&!e.request?second('requestResume','Request to resume','play'):'<div class="waiting"><span></span>Waiting for your invigilator</div>'}</div>`,'','hold')
}
function tick(){
 for(const e of running()){
 if(held(e))continue
 const seconds=remaining(e)
 if(seconds<=0){finish(e,true);continue}
 if(e===exam()&&page==='sit'){
 document.querySelectorAll('.watch .ticks').forEach(el=>{
 if(el.textContent===timeText(seconds))return
 el.textContent=timeText(seconds)
 el.parentElement.classList.toggle('lastMinute',seconds<=60)
 })
 if(seconds<=60&&!e.warned){e.warned=true;signal('Final minute','Your answers will submit automatically.','clock')}
 if(seconds>60)e.warned=false
 }
 }
 document.querySelectorAll('[data-left]').forEach(el=>{
 const e=papers[+el.dataset.left]
 if(e?.ans&&!e.done)el.textContent=held(e)?'Paused':timeText(remaining(e))+' left'
 })
}
setInterval(tick,300)
document.addEventListener('visibilitychange',()=>{if(!document.hidden){tick();broadcastSittings()}})
document.addEventListener('visibilitychange',()=>{
 if(!student()||page!=='sit'||exam().done||held(exam()))return
 const e=exam()
 if(!document.hidden)return
 e.warnings=(e.warnings||0)+1
 if(e.warnings>=(e.warningLimit||schoolRules.limit)){e.paused=true;setPause(e,true);close();render()}
 else signal('Focus warning',e.warnings+' of '+(e.warningLimit||schoolRules.limit)+' warnings used','alert')
 broadcastSittings()
})
for(const type of ['offline','online'])window.addEventListener(type,()=>{
 if(!student())return
 running().forEach(e=>e.offline=type==='offline');broadcastSittings()
})
