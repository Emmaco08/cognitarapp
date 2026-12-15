// All shapes share a lattice. Adjacent points travel together during each change.
function signature(name){
 let key=0
 for(const ch of name)key=(key*31+ch.codePointAt(0))>>>0
 return `<canvas class="weave" data-key="${(key+name.length+2)%5}" width="320" height="320" aria-hidden="true"></canvas>`
}
const meshes=[]
function mesh(shape){
 if(meshes[shape])return meshes[shape]
 const paths=[]
 for(let j=0;j<36;j++){
 const u=j/36,b=TAU*u,c=cos(b),s=sin(b),q=u*2-1,line=[]
 for(let i=0;i<=88;i++){
 const t=TAU*i/88,X=cos(t),Y=sin(t)
 let x,y,z
 if(shape===0){
 const a=1.45*q,v=.52+.34*cos(q*3.1)
 x=.84*X*cos(a)-v*.45*Y*sin(a)
 y=.84*X*sin(a)+v*.45*Y*cos(a)
 z=q*.38+Y*.45
 }else if(shape===1){
 const r=.64+.255*cos(t)
 x=r*c;y=r*s;z=.26*Y+.32*sin(3*b)
 }else if(shape===2){
 const v=.5+.27*cos(q*3.7)
 x=v*X;y=q*.78;z=v*Y
 }else if(shape===3){
 const r=.67+.18*cos(5*t+b)
 x=X*r;y=Y*r;z=.23*s+.19*sin(5*t)
 }else{
 const pow3=v=>Math.sign(v)*pow(abs(v),.28)
 x=.63*pow3(X);z=.63*pow3(Y);y=.62*q
 }
 line.push([x,y,z])
 }
 paths.push(line)
 }
 meshes[shape]=paths;return paths
}
function weave(canvas){
 const ctx=canvas.getContext('2d'),start=performance.now(),seed=+canvas.dataset.key
 const fixed=canvas.closest('.examCover')||reduce.matches
 let last=-100
 function draw(now){
 if(!canvas.isConnected)return
 if(!fixed)requestAnimationFrame(draw)
 if(now-last<34)return
 last=now
 const sec=(now-start)/1000,cycle=sec/3.3,phase=(Math.floor(cycle)+seed)%5
 const a=mesh(phase),b=mesh((phase+1)%5)
 const spin=.48*sin(sec*.61)+.37,tilt=.54+.24*cos(sec*.83)
 const cy=cos(spin),sy=sin(spin),cx=cos(tilt),sx=sin(tilt)
 ctx.clearRect(0,0,320,320);ctx.strokeStyle='#fff';ctx.lineWidth=fixed?2.5:1.55;ctx.lineJoin='round'
 a.forEach((line,j)=>{
 const f=smooth(((cycle%1)-.38-j*.0025)/.52)
 ctx.beginPath()
 let depth=0
 for(let i=0;i<line.length;i++){
 const v=line[i],w=b[j][i],x=v[0]+(w[0]-v[0])*f,y=v[1]+(w[1]-v[1])*f,z=v[2]+(w[2]-v[2])*f
 const x1=cy*x-sy*z,z1=sy*x+cy*z,y1=y*cx+z1*sx,z2=z1*cx-y*sx
 const scale=149*(1+.12*z2)
 depth+=z2
 ctx.lineTo(160+x1*scale,160+y1*scale)
 }
 ctx.globalAlpha=cap(.72+depth/105);ctx.stroke()
 })
 }
 draw(start)
}
function studentMotion(style){
 if(!student())return
 document.querySelectorAll('.weave').forEach(weave)
 const active=$('.subjects .on')
 if(active){
 const strip=active.parentElement
 strip.scrollLeft=active.offsetLeft-(strip.clientWidth-active.offsetWidth)/2
 }
 
 if(style==='still')return
 const tiles=document.querySelectorAll('.examCard,.miniGroup,.planLine,.receiptRow,.stampBox,.resultReview')
 Array.from(tiles).slice(0,12).forEach((el,i)=>motion(el,[{transform:'translateY(18px)',opacity:0},{transform:'none',opacity:1}],500,65+i*55))
}
function myExams(){
 const active=available().filter(p=>!!p.ans)
 const idle=available().filter(p=>!p.ans)
 const filters=tabs('tab',['Available','In progress','Completed'],selectedTab)
 if(!selectedTab&&!idle.length){
  const content=active.length?'<div class="emptyExams">'+icon('clock',35)+'<h3>Nothing new to start</h3><p>'+quantity(active.length,'exam')+' in progress.</p>'+link('tab:1','Continue working','arrow')+'</div>':caughtUpCard(true)
  return root('My exams',filters+content,'',term)
 }
 const rows=[idle,active,results][selectedTab]
 const body=selectedTab===2?rows.map(r=>resultCell(r)).join(''):rows.map(p=>{
 const n=papers.indexOf(p)
 return btn('brief:'+n,`<span class="examCover">${signature(p.name)}</span><span class="grow"><small>${p.ans?'In progress':p.jamb?'JAMB CBT':'School exam'}</small><b>${txt(p.name)}</b><span class="paperMeta">${p.ans?count(p)+'/'+p.qs.length+' answered':quantity(studentSet(p).length,'question')} · ${p.ans?'<span data-left="'+n+'">'+(held(p)?'Paused':timeText(remaining(p))+' left')+'</span>':p.mins+' min'}</span></span>${icon(p.ans?'play':'arrow-up-right',19)}`,'examCard')
 }).join('')
 return root('My exams',filters+`<div class="listIntro"><b>${['Ready to start','Continue working','Past papers'][selectedTab]}</b><span class="num">${String(rows.length).padStart(2,'0')}</span></div>`+(body||`<div class="emptyExams">${icon('check-circle',35)}<h3>${['All caught up','No active exams','No submissions'][selectedTab]}</h3><p>${['New papers will appear here.','Start a paper to resume it here.','Submitted exams will appear here.'][selectedTab]}</p>${selectedTab?link('tab:0','View available exams','arrow'):active.length?link('tab:1','Resume an exam','arrow'):''}</div>`),'',term)
}
function briefing(p){
 const idx=papers.indexOf(p),visible=studentSet(p),g=groups({...p,qs:visible}),waiting=held(p)
 const head=`<div class="briefHero"><div class="briefText"><span class="micro">${p.jamb?'JAMB CBT':txt(p.cls)+' · School exam'}</span>
 <h1>${txt(p.name)}</h1></div>${signature(p.name)}
 <div class="ticketLine"></div><div class="ticketStats">
 <div>${icon('clock',18)}<b>${p.ans?'<span data-left="'+idx+'">'+(waiting?'Paused':timeText(remaining(p))+' left')+'</span>':p.mins+' min'}</b></div>
 <div>${icon('doc',18)}<b>${quantity(studentSet(p).length,'question')}</b></div></div></div>`
 const sections=g.length>1?subtitle('Sections')+'<div class="briefSections">'+g.map(v=>`<div><b>${txt(v.name)}</b><small>${p.ans?v.answered+'/'+v.ids.length+' answered':quantity(v.ids.length,'question')}</small></div>`).join('')+'</div>':''
 const instructions=[['wifi','Save as you go','Stay online and flag questions to review.'],['clock','Watch the time','Your paper submits when time runs out.'],[p.calc?'calculator':'shield',p.calc?'Calculator allowed':'No calculator',p.calc?'Open it from the bottom toolbar.':'Complete this paper without a calculator.']]
 const body=subtitle(p.ans?'Before you resume':'Before you start')+instructions.map(([ic,a,b])=>`<div class="planLine">${icon(ic,20)}<div><b>${a}</b><small>${b}</small></div></div>`).join('')
 return sub('Exam briefing',head+sections+body,`<div class="briefFoot">${check('I’ve read the instructions.','agree',!!p.ans)}${primary('start',p.ans?waiting?'View session':'Resume exam':'Start exam','play')}</div>`)
}
function profileGroup(body){return '<div class="miniGroup">'+body+'</div>'}
function studentProfile(){
 const [n,c,u]=profiles[0]
 return root('Profile',`<div class="profileTop"><div class="printField">${Array.from({length:26},(_,i)=>'<i style="--n:'+i+'"></i>').join('')}</div>${btn('go:editMe',avatar(n)+'<span class="pencil">'+icon('edit',15)+'</span>','profilePhoto','Edit profile')}
 <h2>${txt(n)}</h2><p>@${txt(u)}</p>${btn('go:editMe','Edit profile','editBtn')}</div>`+
 profileGroup(cell('schoolCard','grad',txt(schoolName),txt(c)+' · '+term.split(' · ')[0])+cell('go:summary','trend','Academic standing','',tag(released().length?mean()+'%':'Pending')))+
 profileGroup(cell('go:password','lock','Password')+toggle('theme','Dark appearance','',theme)+cell('go:system','wifi','Connection & updates','',updated?icon('chevron-right',16):tag('Update')))+
 btn('logout',icon('logout',18)+'Sign out','flatAction signOut'))
}
function resultSummary(r){
 const total=r.total,answered=r.ans?Object.keys(r.ans).length:total
 return `<div class="summaryMark"><div><small>${r.open?'Your score':'Result status'}</small><strong>${r.open?percent(r)+'%':'Pending'}</strong></div>
 ${r.open?'<span class="gradeStamp">'+grade(r)+'</span>':icon('clock',32)}</div>
 ${r.open?`<div class="answerStrip">${Array.from({length:Math.min(total,80)},(_,i)=>'<i style="--n:'+i+'" class="'+(r.qs?r.ans[i]===r.qs[i].k?'yes':r.ans[i]==null?'skip':'no':i<r.score?'yes':'no')+'"></i>').join('')}</div>
 <div class="breakdown"><span>${r.score} correct</span><span>${answered-r.score} wrong</span><span>${total-answered} blank</span></div>`:`<p>Your school will release your score after review.</p>`}`
}
function receipt(r){
 const time=r.timeout,answered=r.ans?Object.keys(r.ans).length:r.total
 const art=`<div class="stampBox">${Array.from({length:26},(_,j)=>'<i style="--j:'+j+'"></i>').join('')}<div>${time?icon('hourglass',37):'<svg viewBox="0 0 48 48" width="46" height="46" stroke="currentColor" fill="none" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"><path d="m9 25 10 10 21-23"/></svg>'}</div></div>`
 return frame('',`<div class="receiptContent">${art}<h1>${r.forced?'Exam <i>ended.</i>':time?'Time’s <i>up.</i>':'Paper <i>submitted.</i>'}</h1>
 <p>${r.forced?'Your invigilator submitted this paper.':time?'Your answers were submitted automatically.':'Your answers have been saved.'}</p>
 <div class="receiptCard">
 <div class="receiptRow"><h3>${txt(r.name)}</h3><small>${r.stamp||'Today'}</small></div>
 ${resultSummary(r)}
 <div class="ticketLine"></div>
 <div class="receiptRow"><span>Answered</span><b>${answered} of ${r.total}</b></div>
 <div class="receiptRow"><span>Time used</span><b>${timeText(r.elapsed||0)}</b></div>
 </div></div>`,foot(`<div class="receiptActions">${primary(r.open?'score:'+results.indexOf(r):'nav:results',r.open?'View result':'My results')}${btn('nav:home','Back home','flatAction')}</div>`),'receipt')
}
function scoreSlip(r){
 const answers=r.open&&r.qs&&policies[1]?subtitle('Answer review')+r.qs.map((v,i)=>cell('review:'+i,r.ans[i]===v.k?'check-circle':r.ans[i]==null?'minus':'x-circle','Question '+(i+1),txt(v.t))).join(''):''
 return sub('Result slip',title(txt(r.name),r.date+' · '+term)+`<div class="receiptCard resultReview">${resultSummary(r)}</div>`+answers)
}
function standing(){
 const rows=released().slice().sort((a,b)=>percent(b)-percent(a))
 return sub('Academic standing',title('Term overview',term)+`<div class="miniGroup termSheet"><small>Term average</small><strong>${rows.length?mean()+'%':'–'}</strong><p>Based on ${quantity(rows.length,'released paper')}. Pending grades are excluded.</p></div>`+subtitle('By subject')+rows.map(r=>resultCell(r)).join(''))
}

function flight(){
 return `<svg class="flight" aria-hidden="true" viewBox="0 0 178 202" fill="none">
 <defs>
 <linearGradient id="paperLight" x1="0" y1="0" x2=".86" y2="1">
  <stop stop-color="#fff"/><stop offset=".63" stop-color="#f4f4f4"/><stop offset="1" stop-color="#b4b4b4"/>
 </linearGradient>
 <linearGradient id="foldShade" x1="0" y1="0" x2=".9" y2=".65">
  <stop stop-color="#aaa"/><stop offset="1" stop-color="#393939"/>
 </linearGradient>
 </defs>
 <path class="airTrail" d="M-28 207C23 220 149 182 123 147C100 117 64 165 105 167C174 170 139 84 67 107C36 117 25 147 20 135C14 124 45 101 74 84" stroke="#fff" stroke-width="1.3" stroke-linecap="round" stroke-dasharray="3 6" opacity=".62"/>
 <g class="gliders">${[[27,51,4],[48,25,2.5],[140,108,4],[55,170,3],[12,94,2.5],[158,68,2.4],[154,159,2]].map(([x,y,r],i)=>`<path d="M${x-r} ${y}q${r} 0 ${r} ${-r}q0 ${r} ${r} ${r}q${-r} 0 ${-r} ${r}q0 ${-r} ${-r} ${-r}Z" fill="#fff" style="--i:${i}"/>`).join('')}</g>
 <g class="planeMove"><g class="plane">
 <path d="M19 63L152 14L74 81Z" fill="url(#paperLight)"/>
 <path d="M74 81L152 14L68 111Z" fill="url(#foldShade)"/>
 <path d="M68 111L83 77L102 85Z" fill="#909090"/>
 <path d="M83 77L152 14L119 104Z" fill="url(#paperLight)"/>
 <path d="M19 63L152 14L119 104" stroke="#fff" stroke-width=".85"/>
 </g></g></svg>`
}
function caughtUpCard(inLibrary=false){
 const any=results.length>0
 return `<section class="clearSky">
 ${flight()}
 <h2>All caught<br><i>up.</i></h2>
 <p>${any?'No exams left to take.':'No exams available yet.'}</p>
 ${any?primary(inLibrary?'tab:2':'nav:results',inLibrary?'Past papers':'View results','arrow','flightAction'):''}
 </section>`
}
function caughtUpHome(){
 const checklist=released()
 return caughtUpCard()+stats([results.length,'Completed','nav:results'],[checklist.length,'Released','nav:results'],[checklist.length?mean()+'%':'–','Average','go:summary'])+
 (results.length?subtitle('Latest results','nav:results')+
 results.slice(0,3).map(r=>resultCell(r)).join(''):'')
}
