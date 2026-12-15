// A single field of points carries the launch mark through all three scenes.
const TAU=Math.PI*2, {sin,cos,sqrt,abs,pow,min,max}=Math
const cap=v=>min(1,max(0,v)),smooth=v=>cap(v)**2*(3-2*cap(v))
const chapters=[
 ['Online exams','Your exams,','anywhere.','Take school exams and JAMB practice papers on your phone.'],
 ['Exam tools','Read at','your pace.','Expand a passage, zoom in on a diagram or flag a question to revisit before time runs out.'],
 ['Results','See your','progress.','Track your term average and review your answers as soon as your school releases results.'],
 ['Copilot','Plan with','Copilot.','Teachers can draft questions and check answer keys. Admins can review school activity in one place.'],
 ['School cloud','Keep work','in sync.','Papers, scores and new registrations are ready to import when your school returns to its desktop.'],
 ['Your account','One school.','One login.','Enter your School ID, then sign in with the same username and password you use in class.']
]
function introCopy(){
 const [tag,a,b,body]=chapters[slide]
 return `<div class="verse"><h1><span><strong>${a}</strong></span><span><em>${b}</em></span></h1><p>${body}</p></div>`
}
function steps(){return chapters.map(([title],j)=>btn('slide:'+j,'',slide===j?'active':'',title,'aria-current="'+(slide===j?'step':'false')+'"')).join('')}
function onboarding(){
 return `<section class="story"><div class="storyTop"><div class="steps">${steps()}</div><div class="row">${circ('theme',theme?'sun':'moon','Change appearance')}${link('go:school','Skip')}</div></div>
 <div class="universe"><canvas aria-hidden="true"></canvas></div>
 <div class="storyText" aria-live="polite">${introCopy()}</div>
 <div class="storyBottom"><span class="chapterName">${chapterLabel()}</span>${btn('advance',icon('arrow',28),'forward',slide===chapters.length-1?'Find my school':'Continue')}</div></section>`
}
let scene=null
function moveChapter(i){
 if(page!=='intro'||i===slide)return
 if(i>=chapters.length){go('school');return}
 if(i<0)return
 const prev=slide;slide=i
 $('.steps').innerHTML=steps()
 $('.storyText').innerHTML=introCopy()
 $('.chapterName').innerHTML=chapterLabel();const forward=$('.forward');forward.title=i===chapters.length-1?'Find my school':'Continue';forward.setAttribute('aria-label',forward.title)
 motion(forward.querySelector('svg'),[{transform:'translateX(-15px)',opacity:0},{transform:'none',opacity:1}],360)
 scene?.move(i,prev)
}
function launch(){
 if(reduce.matches)return
 if(page==='intro'&&scene){scene.restart();return}
 const el=document.createElement('div');el.className='replay';el.innerHTML='<canvas></canvas>';$('#glass').append(el)
 runScene(el.firstChild,true)
}
function runScene(canvas,replay=false){
 let seed=115
 const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 const ctx=canvas.getContext('2d'),N=5100
 const pos=new Float32Array(N*3),from=new Float32Array(N*3),logo=[],globe=[],book=[],lock=[],noise=[]
 const stencil=document.createElement('canvas');stencil.width=stencil.height=200
 const pen=stencil.getContext('2d')
 document.querySelectorAll('#ct-mark path').forEach(p=>pen.fill(new Path2D(p.getAttribute('d'))))
 const ink=pen.getImageData(0,0,200,200).data
 for(let j=0;j<40000;j++)if(ink[j*4+3]>128)logo.push([(j%200-95)/146,(Math.floor(j/200)-100)/146])
 if(!logo.length)logo.push([0,0])
 for(let j=0;j<N;j++){
  const u=rnd(),v=rnd(),w=rnd(),r=rnd()
  noise.push([u,v,w,r])
  // Curved parallels along the globe, with three orbital trails.
  const k=j%100,lat=(Math.floor(j/100)/41-.5)*Math.PI,theta=k*.06283185+sin(lat*3)*.26
  globe.push([cos(lat)*cos(theta),sin(lat),cos(lat)*sin(theta)])
  // Facing sheets share a central binding. The upper leaves flex independently.
  const leaf=j%2?1:-1,level=j<3200?0:1+Math.floor((j-3200)/380)
  const f=j<3200?Math.floor(j/2)%40/39:u,g=j<3200?Math.floor(j/80)/39:v
  book.push([leaf*(.012+f),g-.5,level])
  // Sample the body of the lock around the keyhole and round the corners.
  let x,y
  do{x=rnd()*1.6-.8;y=rnd()*1.15-.23}while(x*x+(y-.21)**2<.027||(abs(x)<.07+(y-.3)*.08&&y>.21&&y<.64)||max(0,abs(x)-.62)**2+max(0,abs(y-.345)-.395)**2>.0324)
  let z=(j%6===0?-1:1)*.19
  if(j<1550){
   const h=u*2.45-.44,d=.49+.091*cos(v*TAU),a=min(1.57,max(0,h))
   x=h<0?-d:h>1.57?d:-d*cos(2*a)
   y=-.61-d*sin(2*a)+max(-h,h-1.57,0);z=.092*sin(v*TAU)
  }else if(j<2080){x=(u>.5?1:-1)*.8;z=(w-.5)*.38}
  lock.push([x,y,z])
 }
 let time=performance.now(),begin=time,change=time,phase=slide,mode='idle',last=0,px=0,py=0,tx=0,ty=0,tapped=-10000,dir=1,wasIntro=false
 let width,height,ratio
 function resize(){
  width=canvas.clientWidth;height=canvas.clientHeight;ratio=min(devicePixelRatio||1,2)
  canvas.width=width*ratio;canvas.height=height*ratio;ctx.setTransform(ratio,0,0,ratio,0,0)
 }
 resize()
 const host=canvas.closest('.story')
 const target={x:width/2,y:height*.25}
 if(replay){
  const anchor=$('.dash .avatar,.gateArt')
  if(anchor){
   const b=anchor.getBoundingClientRect(),c=canvas.getBoundingClientRect()
   target.x=(b.left+b.width/2-c.left)*width/c.width
   target.y=(b.top+b.height/2-c.top)*height/c.height
  }
 }
 function restart(){
  mode='start';begin=performance.now();host?.classList.add('opening');wasIntro=true
 }
 function move(n,prev){
  if(mode==='start')host?.classList.remove('opening')
  phase=n;dir=n>prev?1:-1;change=performance.now();from.set(pos);mode='morph'
  if(reduce.matches)paint(change+1300)
 }
 function aim(e){
  const b=canvas.getBoundingClientRect()
  tx=(e.clientX-b.left)/b.width-.5;ty=(e.clientY-b.top)/b.height-.5
 }
 canvas.addEventListener('pointerdown',e=>{aim(e);tapped=performance.now()})
 canvas.addEventListener('pointermove',aim)
 for(const name of ['pointerup','pointerleave','pointercancel'])canvas.addEventListener(name,()=>{tx=ty=0})
 const api={move,restart}
 if(replay)restart()
 function paint(now){
  if(!canvas.isConnected)return
  if(!reduce.matches)requestAnimationFrame(paint)
  if(now-last<(mode==='idle'&&now-tapped>1600?30:15)&&!reduce.matches)return
  last=now
  if(width!==canvas.clientWidth||height!==canvas.clientHeight)resize()
  if(!width||!height)return
  const opening=mode==='start',age=(now-begin)/1000,secs=(now-time)/1000
  if(replay&&age>2.02){canvas.parentNode.remove();return}
  if(opening&&age>1.19&&!replay)host.classList.remove('opening')
  if(opening&&age>2.43)mode='idle'
  if(mode==='morph'&&now-change>1260)mode='idle'
  const a=opening?smooth((age-1.15)/1.06):1
  const cx=width*.5,field=canvas.parentNode,cy=replay?height*.5:field.offsetTop+field.clientHeight*.5,unit=min(width*.332,field.clientHeight*.405)
  const center=cy+(opening&&!replay?(host.clientHeight*.5-cy)*(1-a):0)
  ctx.clearRect(0,0,width,height)
  ctx.fillStyle=theme?'#fff':'#0b0b0b'
  px+=(tx-px)*.085;py+=(ty-py)*.085
  const rx=sin(secs*.73)*.14+py*.76,ry=sin(secs*.65)*.26+px*1.18
  const spin=secs*.24+px*1.55,c=cos(spin),s=sin(spin)
  const wave=(now-tapped)/1000
  for(let j=0;j<N;j++){
   const [u,v,w,r]=noise[j]
   let x=0,y=0,z=0,alpha=.9,sz=.92
   if(replay){x=cos(u*TAU)*.5;y=sin(u*TAU)*.5;alpha=0}else if(phase===0){
    const [gx,gy,gz]=globe[j]
    if(j<4200){
     x=gx*c-gz*s;z=gz*c+gx*s;y=gy
     const lift=.034*sin(gy*8+secs*2.5+3*x)
     y+=lift;x*=1+lift
     alpha=z<0?.16:.56+.4*w
     sz=z<0?.74:1.1+v*.53+pow(max(0,sin(gy*3+secs*2.1)),22)*.62
    }else{
     const h=Math.floor((j-4200)/300),q=(j%300)/300*TAU+secs*(.28+h*.12)
     x=(1.25+h*.052)*cos(q);y=sin(q)*(.22+h*.11);z=sin(q)*1.26
     const rot=h*.21-.28+rx
     const xx=x*cos(rot)-y*sin(rot);y=y*cos(rot)+x*sin(rot);x=xx
     if(z<0&&x*x+y*y<1)alpha=.05;else alpha=.68
     sz=j%300===0?5:1+.6*r
    }
    const tilt=-.32+rx
    const xx=x*cos(tilt)-y*sin(tilt);y=x*sin(tilt)+y*cos(tilt);x=xx
   }else if(phase===1){
    const [xx,g,l]=book[j],f=abs(xx),h=sin(f*2.85)
    x=xx*1.12;y=.07+g*.99-.38*h-.11*f+l*.067*f+.04*cos(secs*2+f*4+g)*f
    z=g*1.32
    if(l===1||l===2){
     const theta=(.5+.5*sin(secs*1.32+l*.74))*.96
     x*=cos(theta);y-=sin(theta)*f*.82
    }
    y+=x*.115;alpha=l?.68:.98;sz=l?1.22:1.52
   }else if(phase===2){
    const bar=j%5, row=Math.floor(j/5),h=[.64,1.13,.89,1.55,1.94][bar]*(.93+.07*sin(secs*2.4-bar))
    x=(bar-2)*.45+(row%20/19-.5)*.31;y=.88-h*(Math.floor(row/20)/50);z=.26*(r-.5)
    alpha=.4+bar*.14;sz=1.75
   }else if(phase===3){
    const t=(j%170)*TAU/170+secs*.32, b=Math.floor(j/170)*TAU/30
    const d=.805+.286*cos(b+3*t+secs)
    x=d*cos(t);y=d*sin(t);z=.52*sin(b+3*t+secs)
    y+=.12*cos(3*t-secs);alpha=.58+z*.72;sz=1.57+z*.58
   }else if(phase===4){
    const dir=j%2?1:-1,t=(j%255)*.02464+secs*.87*dir,a=Math.floor(j/255)*.13
    x=cos(t)*1.13;y=.56*sin(2*t+a*.31);z=.5*sin(t)+.2*cos(a*2)
    alpha=.6+.4*sin(t*2+secs);sz=1.5+.75*cos(t+secs)
   }else{
    ;[x,y,z]=lock[j]
    if(j<1550)y-=.12*(.5+.5*sin(secs*1.9))
    y+=.09;alpha=z<-.1?.22:.88;sz=1.35
   }
   if(phase!==0){
    const turn=ry+.17,xx=x*cos(turn)+z*sin(turn);z=z*cos(turn)-x*sin(turn);x=xx;y-=z*(rx+.13)
   }
   if(wave<1.42&&!reduce.matches){
    const dist=sqrt((x-px*3)**2+(y-py*3)**2)
    const force=.17*Math.exp(-36*(dist-wave*2)**2)*(1-wave/1.42)
    x+=force*(x-px*3);y+=force*(y-py*3);sz+=force*5
   }
   if(!reduce.matches&&j%11===0){
    const sparkle=pow(max(0,cos(secs*2+u*TAU)),38)
    sz+=sparkle*1.55;alpha+=sparkle*.36
   }
   const m=j*3
   if(mode==='morph'||opening){
    const b=opening?(replay?smooth((age-.91-u*.18)/.82):smooth((age-1.12-u*.27)/.93)):smooth(((now-change)/1000-u*.32)/.86)
    let ax=from[m],ay=from[m+1],az=from[m+2]
    if(opening){
     const pt=logo[Math.floor(r*logo.length)],t=smooth((age-.19*u)/.72)
     const theta=w*TAU+(1-t)*1.6,dist=(1-t)*(2.9*v+.75)
     ax=pt[0]*1.04+dist*cos(theta);ay=pt[1]*1.04+dist*sin(theta);az=0
     alpha=(.26+.72*t)*(1-b)+alpha*b;sz=1.35*(1-b)+sz*b
    }
    const spread=sin(b*Math.PI)
    x=ax*(1-b)+x*b+dir*(w-.5)*1.36*spread
    y=ay*(1-b)+y*b+(v-.5)*1.95*spread
    z=az*(1-b)+z*b
   }
   pos[m]=x;pos[m+1]=y;pos[m+2]=z
   const depth=1+z*.085
   const size=sz*depth
   ctx.globalAlpha=min(1,alpha)
   if(replay){
    const f=smooth((age-.9)/.88)
    ctx.fillRect(cx+(target.x-cx)*f+x*unit*depth*(1-f*.84),center+(target.y-center)*f+y*unit*depth*(1-f*.84),size,size)
   }else ctx.fillRect(cx+x*unit*depth,center+y*unit*depth,size,size)
  }
  ctx.globalAlpha=1
 }
 if(reduce.matches)paint(time+1);else requestAnimationFrame(paint)
 return api
}
function examBanner(p){
 const total=studentSet(p).length,answered=count(p),wide=p.name.length>24||/\S{13}/.test(p.name)
 return `<section class="hero appear generic${wide?" wide":""}">${motif(p)}<div class="heroCopy">
 <span class="status">${p.ans?held(p)?'Paused':'In progress':'Available now'}</span>
 <h2 class="${wide?'lengthy':''}">${txt(p.name)}</h2>
 <p>${total} question${total===1?'':'s'} · ${p.mins} min</p>
 ${p.ans?`<div class="coverage">${progress(100*answered/total)}<small>${answered} of ${total} answered</small></div>`:''}
 ${primary('brief:'+papers.indexOf(p),p.ans?held(p)?'View session':'Resume exam':'View exam','arrow','compact')}</div></section>`
}
function radioWave(){
 return `<svg viewBox="0 0 346 160" class="signalArt" aria-hidden="true">${[0,1].map(side=>`<g transform="${side?'translate(346,0) scale(-1,1)':''}"><g class="end">${Array.from({length:25},(_,i)=>`<path d="M-50 ${20+i*5} C40 ${200-i*9} 68 ${-36+i*10} 141 80" style="animation-delay:${-i*.042}s" />`).join('')}<circle cx="141" cy="80" r="5" fill="currentColor"/><circle class="echo" cx="141" cy="80" r="13"/></g></g>`).join('')}<g class="joined"><circle cx="173" cy="80" r="19" fill="var(--ink)" stroke="var(--paper)" stroke-width="4"/><path d="M166 80l5 5 9-10" stroke="var(--paper)" stroke-width="2.4"/></g></svg>`
}
let reconnectTimer,lastActive
function disconnected(sim){
 if(tour)endTour(false)
 if(offline)return
 clearTimeout(reconnectTimer)
 offline=true
 let panel=$('#connection')
 if(!panel){
  panel=document.createElement('section');panel.id='connection';panel.setAttribute('role','alertdialog');panel.setAttribute('aria-label','Connection lost')
  lastActive=document.activeElement;$('#glass').append(panel)
 }
 panel.className='lost';app.inert=true;overlay.inert=true
 panel.innerHTML=`<div class="netHead"><span class="status">Offline</span><small>Network</small></div>
 <div class="netBody">${radioWave()}<h1>Connection<br><i>lost.</i></h1>
 <p>${page==='sit'?'Keep this tab open. Your exam timer is still running.':'Your place is saved in this tab. We’ll reconnect when your network returns.'}</p></div>
 <div class="netFoot">${primary('restore','Try again','refresh')}<small role="status">Checking for a connection…</small></div>`
 panel.querySelector('button').focus({preventScroll:true})
}
function connected(){
 if(!offline)return
 const pane=$('#connection')
 if(!navigator.onLine){
  pane.querySelector('.netFoot small').textContent='Still offline. Check Wi-Fi or mobile data.'
  return
 }
 offline=false;pane.className='restored'
 pane.querySelector('.netHead').innerHTML='<span class="status">Online</span>'
 pane.querySelector('h1').innerHTML='Back<br><i>online.</i>'
 pane.querySelector('p').textContent='Connection restored. Returning to your screen…'
 pane.querySelector('.netFoot').style.visibility='hidden'
 reconnectTimer=setTimeout(()=>{
  pane.remove();overlay.inert=false;app.inert=!!popup
  if(lastActive?.isConnected)lastActive.focus({preventScroll:true})
 },reduce.matches?450:1750)
}
let featured=null,cardTouch=null
function motif(p){
 const items=available()
 if(items.length===1)return '<div class="motif">'+signature(p.name)+'</div>'
 const pos=items.indexOf(p)
 return btn('cycle',signature(p.name)+'<span class="paperSteps">'+(items.length<7?items.map((_,i)=>'<i class="'+(i===pos?'on':'')+'"></i>').join(''):(pos+1)+' / '+items.length)+'</span>','motif','Show next exam')
}
function cyclePaper(delta){
 const items=available()
 if(items.length<2)return
 const current=items.includes(featured)?featured:items.find(v=>v.ans)||items[0]
 featured=items[(items.indexOf(current)+items.length+delta)%items.length]
 repaint()
 motion($('.heroCopy'),[{opacity:.1,transform:'translateX('+delta*24+'px)'},{opacity:1,transform:'none'}],430)
 motion($('.motif'),[{opacity:0,transform:'rotate('+delta*50+'deg) scale(.7)'},{opacity:1,transform:'none'}],520)
}
app.addEventListener('touchstart',e=>{
 cardTouch=e.target.closest('.generic')?e.touches[0]:null
},{passive:true})
app.addEventListener('touchend',e=>{
 if(!cardTouch||!e.target.closest('.generic'))return
 const dx=e.changedTouches[0].clientX-cardTouch.clientX,dy=e.changedTouches[0].clientY-cardTouch.clientY
 cardTouch=null
 if(Math.abs(dx)>48&&Math.abs(dy)<Math.abs(dx)*.65){
  if(e.cancelable)e.preventDefault()
  cyclePaper(dx<0?1:-1)
 }
},{passive:false})
