
// An isolated, read-only layer on top of the screens the user will actually use.
let tour=null
const routesByRole=[
 [
 ['home','.generic,.clearSky','Your exam desk','Home shows the next paper you can take. If you’ve finished everything, you’ll see your latest results instead.'],
 ['exams','.tabs','Find your papers','Switch between available, in progress and completed exams. Open an unfinished paper to continue where you left off.'],
 ['brief','.briefHero','Before you start','Check the time limit, question count and calculator rules. The timer starts when you accept the instructions and start the exam.'],
 ['sit','.examHead','Watch the clock','This is a practice view. During a real exam the timer counts down, and the paper submits automatically at zero.'],
 ['sit','.examDock','Move between questions','Use the grid to jump to a question. The calculator appears here when allowed. Flag tricky questions and review them before submitting.'],
 ['results','.performance','See your progress','Results shows your term average. Only released scores count. Open a paper to review answers when your school allows it.'],
 ['profile','.profileTop','Make it yours','Edit your name and photo here. Scroll down to change your password, choose dark mode or take this tour again.']
 ],
 [
 ['home','.teachHero','Create your first paper','Start with a blank paper, import questions, build a JAMB mock or work with Copilot. New papers stay in drafts until you start them.'],
 ['papers','.libraryBar','Find a draft','Filter by class or search for the paper. Open an inactive paper to edit it. Stop a live exam before changing its content.'],
 ['paper','.quickTools','Build the question set','Use the question bank or import a file. In Structure, group questions around a shared passage and set the order for each section.'],
 ['paper','.foot','Check before launch','Add a question, mark the correct choice and preview the answer key. Start exam makes the paper available to eligible students.'],
 ['copilot','.askBox','Plan with Copilot','Describe the subject, class and number of questions. Use Tools for a guided request. Review the draft and answers before approving.'],
 ['classes','.courseHeader','Know your class','Switch classes along the top. Check the roster, track progress and add students when your school allows it.'],
 ['live','.monitorHero','Support live exams','Open Live support from Home. Select a student to adjust time or resume a paused attempt. Pause all affects every active sitting.'],
 ['profile','[data-a="go:reports"]','Review results','Open Results & grades to inspect submissions. Your school decides who can release scores. Replay the tour from Profile.']
 ],
 [
 ['home','.accessHero','Your school at a glance','See how many exams are live and how many students are writing. Manage access controls who can sign in.'],
 ['cloud','.powerFace','Control access','The power button pauses or restores school access. Use the separate switches below for teachers and students. Admins retain access.'],
 ['papers','.adPills','Manage papers','Teachers write regular and JAMB papers. Filter by status, open an inactive paper to preview and start it, or use Select for bulk actions.'],
 ['entrance','[data-a="newEntry"]','Common Entrance','This is where admins can create exams and add questions. Set the cutoff, manage applicants and grant teachers access.'],
 ['people','.tabs','Manage your directory','Choose Students, Teachers or Admins before tapping +. Open a teacher to manage assignments and hand over papers.'],
 ['live','.pulseBanner','Support active sittings','Open Live support from Home to review requests, pause a sitting or adjust time. Check the scope before using a school-wide control.'],
 ['reports','[data-a="go:releases"]','Release results','Check individual scripts and choose which scores to share. Bulk release changes visibility for everyone on the selected papers.'],
 ['copilot','.askBox','Ask about your school','Try a daily briefing, review admissions or check pending approvals. Tools and recommendations follow your admin permissions.'],
 ['profile','[data-a="go:settings"]','Set school policies','Manage classes, subjects, grading and registration in School settings. Return to Profile for backups, audit logs or another tour.']
 ]
]
const tourIcon=()=>'<span class="compass"><svg width="25" height="25" viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="16" cy="16" r="13"/><g><path d="M22 10 18.4 18.4 10 22 13.6 13.6Z"/><path d="M22 10 18.4 18.4 13.6 13.6Z" fill="currentColor"/></g></svg></span>'
const stepTotal=()=>routesByRole[role].length
function showTourEntry(style){
 if(tour)return
 if(page==='home'&&!recall(prefKey('tour'))&&!acct().offered&&style!=='still'){
  acct().offered=true
  const hero=app.querySelector('.accessHero,.teachHero,.generic,.clearSky')
  hero?.insertAdjacentHTML('afterend',`<div class="firstVisit">${btn('tourOpen',tourIcon()+'<span class="grow"><b>Take a quick tour</b><small>'+roles[role]+' guide · '+stepTotal()+' steps</small></span>'+icon('arrow',18),'tourLaunch')}${circ('tourDismiss','x','Dismiss tour invitation','tiny')}</div>`)
 }
 if(page==='profile'){
  const anchor=app.querySelector('.profileTop,.teacherId,.adIdentity')
  anchor?.insertAdjacentHTML('afterend',btn('tourOpen',tourIcon()+'<span class="grow">App tour<small>'+roles[role]+' guide · '+stepTotal()+' steps</small></span>'+icon('chevron-right',17),'tourLaunch replayTour'))
 }
}
function tourAction(k){
 if(k==='tourDismiss'){
  remember(prefKey('tour'),'dismissed')
  $('.firstVisit')?.remove();return true
 }
 if(k==='tourOpen'&&!tour){
  remember(prefKey('tour'),'started')
  const layer=document.createElement('section')
  layer.id='walk';layer.setAttribute('role','dialog');layer.setAttribute('aria-modal','true');layer.setAttribute('aria-label',roles[role]+' app tour')
  layer.innerHTML='<div class="spot"></div><article class="coach" tabindex="-1" aria-labelledby="coachTitle" aria-describedby="coachText"></article>'
  tour={layer,index:0,origin:page,y:$('.scroll').scrollTop,tab:selectedTab}
  clearNotice();app.inert=true;page='guide';selectedTab=0
  $('#glass').append(layer)
  layer.addEventListener('touchstart',e=>{tour.touch=e.touches[0]},{passive:true})
  layer.addEventListener('touchend',e=>{
   if(!tour?.touch)return
   const d=e.changedTouches[0],dx=d.clientX-tour.touch.clientX
   if(Math.abs(dx)>65&&Math.abs(d.clientY-tour.touch.clientY)<48)moveTour(dx>0?-1:1)
  },{passive:true})
  tour.observer=new ResizeObserver(placeTour)
  tour.observer.observe(layer)
  tour.observer.observe(layer.querySelector('.coach'))
  paintTour()
  return true
 }
 if(!tour)return false
 if(k==='tourNext'||k==='tourBack')moveTour(k==='tourNext'?1:-1)
 if(k==='tourEnd'||k==='tourSkip')endTour(k==='tourEnd')
 return true
}
function sampleDesk(){
 const p=setupPaper({...paper('Cell biology',biology.slice(0,3),15,'doc',false),subject:'Biology'})
 return desk(p)
}
function tourView(screen){
 const sample={...paper('Biology',biology,15),ans:{0:1},flags:{},end:Date.now()+900000}
 switch(screen){
 case 'home':return admin()?adminHome():home()
 case 'profile':return admin()?adminProfile():teacher()?staffProfile():studentProfile()
 case 'exams':return myExams()
 case 'brief':return briefing(sample)
 case 'sit':{
  const old=qi;qi=0
  try{return sitting(sample)}finally{qi=old}
 }
 case 'results':return transcript()
 case 'paper':return sampleDesk()
 case 'papers':return admin()?adminPapers():listPapers()
 case 'classes':return classScreen()
 case 'copilot':return copilot({...acct(),chat:[],busy:false,unsent:'',quoting:null})
 case 'live':return admin()?adminSupport():support()
 case 'entrance':return entranceHome()
 case 'cloud':return adminAccess()
 case 'reports':return reportScreen()
 case 'people':return peopleScreen()
 }
}
function paintTour(dir=1){
 const {layer,index}=tour,[screen,target,title,copy]=routesByRole[role][index],last=index===stepTotal()-1
 if(tour.screen!==screen){
  tour.screen=screen
  app.dataset.page=screen
  app.innerHTML=tourView(screen)
  app.getAnimations?.({subtree:true}).filter(a=>a.effect.getTiming().iterations!==Infinity).forEach(a=>a.finish())
  if($('.adOrbit'))drawOrbit($('.adOrbit'))
  app.querySelectorAll('.weave').forEach(weave)
  if($('.dots'))runParticles($('.dots'))
 }
 const card=layer.querySelector('.coach')
 card.innerHTML=`<div class="coachBar"><span>${roles[role]} tour &nbsp; ${index+1} / ${stepTotal()}</span>${last?circ('tourEnd','x','Close tour','tiny'):link('tourSkip','Skip')}</div>
 <div class="coachProgress">${routesByRole[role].map((_,j)=>'<i class="'+(j<=index?'filled':'')+'"></i>').join('')}</div>
 <div class="coachWords" aria-live="polite"><h2 id="coachTitle">${title}</h2><p id="coachText">${copy}</p></div>
 <div class="coachFoot">${index?circ('tourBack','chevron-left','Previous step'):tourIcon()}${primary(last?'tourEnd':'tourNext',last?'Finish tour':'Next',last?'check':'arrow','compact')}</div>`
 tour.target=app.querySelector(target)
 placeTour()
 card.focus({preventScroll:true})
 motion(card.querySelector('.coachWords'),[{transform:'translateX('+dir*16+'px)',opacity:.1},{transform:'none',opacity:1}],370)
}
function moveTour(d){
 if(!tour||tour.index+d<0||tour.index+d>=stepTotal())return
 tour.index+=d;paintTour(d)
}
function placeTour(){
 if(!tour||!tour.target)return
 const {layer,target}=tour,card=layer.querySelector('.coach'),spot=layer.querySelector('.spot')
 const frame=layer.getBoundingClientRect(),scale=frame.width/layer.clientWidth,H=layer.clientHeight,W=layer.clientWidth
 if(!scale)return
 const scroller=target.closest('.scroll')
 if(scroller){
  const t=target.getBoundingClientRect(),s=scroller.getBoundingClientRect()
  scroller.scrollTop+=(t.top-s.top)/scale-16
 }
 const r=target.getBoundingClientRect(),x=Math.max(6,(r.left-frame.left)/scale-6),y=Math.max(6,(r.top-frame.top)/scale-6)
 const w=Math.min(W-x-6,r.width/scale+12),h=Math.min(H-y-6,r.height/scale+12)
 const room=card.offsetHeight,margin=14,below=H-y-h
 const down=below>room+30||below>=y
 const top=down?Math.min(H-room-margin,y+h+18):Math.max(margin,y-room-18)
 const clipped=down?Math.min(h,top-y-10):Math.min(h,y+h-top-room-10)
 Object.assign(spot.style,{left:x+'px',width:Math.max(0,w)+'px',height:Math.max(0,clipped)+'px',top:(down?y:y+h-clipped)+'px'})
 card.style.top=top+'px'
 card.classList.toggle('above',!down)
 card.style.setProperty('--tip',Math.min(W-62,Math.max(30,x+w/2-card.offsetLeft))+'px')
}
function endTour(done){
 if(!tour)return
 const {origin,y,tab,layer,observer}=tour
 remember(prefKey('tour'),done?'complete':'skipped')
 observer.disconnect();layer.remove();app.inert=false;tour=null
 page=origin;selectedTab=tab;render('back');$('.scroll').scrollTop=y
 const focus=app.querySelector('.replayTour,.nav .on')
 focus?.focus({preventScroll:true})
}
document.addEventListener('keydown',e=>{
 if(!tour)return
 const keys={Escape:'tourSkip',ArrowLeft:'tourBack',ArrowRight:'tourNext'}
 if(keys[e.key]){e.preventDefault();tourAction(keys[e.key])}
 if(e.key==='Tab'){
  const actions=[...tour.layer.querySelectorAll('button')],i=actions.indexOf(document.activeElement)
  e.preventDefault();actions[(i<0?(e.shiftKey?actions.length-1:0):i+(e.shiftKey?-1:1)+actions.length)%actions.length].focus()
 }
 e.stopImmediatePropagation()
},true)

