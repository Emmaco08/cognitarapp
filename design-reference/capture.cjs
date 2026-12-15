const {chromium}=require('playwright')
;(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[]})
try{
const light=process.argv[2]!=='dark',width=Number(process.argv[3]||390),height=width===320?640:width===430?932:844
const variant=(light?'light':'dark')+'-'+width
const p=await b.newPage({colorScheme:light?'light':'dark',timezoneId:'Africa/Lagos',viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
p.on("pageerror",e=>{console.error(e);process.exitCode=1})
await p.addInitScript(()=>{const D=Date;window.Date=class extends D{constructor(...args){super(...(args.length?args:['2026-12-14T07:41:00Z']))}static now(){return new D('2026-12-14T07:41:00Z').getTime()}}})
await p.route('**/*',r=>r.fulfill({path:'public/'+(r.request().url().endsWith('.js')?'equations.js':'index.html')}));await p.goto('http://localhost/')
await p.evaluate(()=>document.fonts.ready)
const fs=require('fs')
const screens=[]
const folder='handoff/measured/'+variant
fs.mkdirSync(folder,{recursive:true})
const measure=require('./measure.cjs')
async function capture(id){
 const spec=await p.evaluate(measure)
 if(!spec.nodes.length||spec.theme!==(light?'light':'dark'))throw Error(id)
 fs.writeFileSync(folder+'/'+id+'.json',JSON.stringify({id,...spec},null,1))
 if(width===390)await p.screenshot({path:folder+'/'+id+'.png'})
}
const map=[
 ['shared','intro intro.1 intro.2 intro.3 intro.4 intro.5 school school.help school.invalid login login.error login.help register pending'],
 ['student','home profile editMe password system exams exams.active exams.done brief sit sit.figure sit.passage sit.jamb sit.paused sit.map sit.calc sit.submit finished finished.timeout results summary score'],
 ['teacher','home profile editMe password system papers papers.methods paper paperSettings create organise organise.section organise.group compose compose.math bank preview jamb import live live.session classes person addPerson progression reports report analytics workspace entrance entryDesk'],
 ['admin','home profile editMe password system people people.teacher people.admin member memberForm memberForm.teacher memberForm.admin pendingList progression cloud cloud.pause importStatus settings billing logs rules grading scheme subjects classSetup storage backups provider identity usage reports report attempts classStats analytics warnings releases live live.session papers paper paper.start sharing readerExam testRun entrance entryForm entryDesk organise bank compose preview entryInsights delegates decisions decisions.applicant cutoff merit ceLive ceSettings'],
 ...['teacher','admin'].map(who=>[who,'copilot copilot.recommended library toolbox favorites memory'])
]
const metadata=await p.evaluate(()=>({nav:[0,1,2].map(i=>{role=i;return navLinks()}),tours:routesByRole,tools:commands.map(c=>({id:c[0],label:c[1],description:c[2],roles:c[5]})),topics,viewport:[390,844],roles}))
for(const [who,list] of map)for(const state of list.split(' ')){
 const id=who+'-'+state
 const data=await p.evaluate(([who,state])=>{
 const [screen,opt]=state.split('.')
 if(fxState)endFx();close()
 role=Math.max(0,['student','teacher','admin'].indexOf(who));acct().offered=false
 acct().topicLog=opt==='recommended'?[{key:teacher()?'generate':'ce'}]:[]
 current=student()?opt==='jamb'?1:0:3
 selectedTab=opt==='active'?1:opt==='done'?2:0
 page=screen;stack=[];entryPaper=entryPapers[0];arg='';editIndex=-1;previewQ=0;slide=+opt||0;qi=opt==='figure'?2:opt==='passage'?1:0;reader=opt==='figure'?1:0
 if(admin()&&['organise','bank','compose','preview'].includes(page))stack=[['entryDesk','',0,0]]
 directoryTab=opt==='teacher'?1:opt==='admin'?2:0;personRef=page==='member'?pupils[0]:null
 draftScheme=schemes[0];profileName=pupils[0];analyticsClass='SS 3'
 for(const item of papers){delete item.ans;item.paused=false}
 if(teacher()&&screen!=='entryDesk')setupPaper(papers[current])
 if(student()&&(screen==='sit'||opt==='active'))Object.assign(exam(),{ans:{0:1},flags:{2:true},end:Date.now()+872000,paused:opt==='paused'})
 if(screen==='finished'){
 if(!results[0].ans)results.unshift({name:'Biology',score:4,total:5,elapsed:254,open:true,ans:{0:1,1:0,2:1,3:2,4:1},qs:biology,date:'Today'})
 results[0].timeout=opt==='timeout'
 }
 render('still')
 if(screen==='login'&&opt==='error'){$('#username').value=profiles[0][2];signInProblem()}
 if(screen==='school'&&opt==='help')dialog('id')
 if(screen==='school'&&opt==='invalid')act('lookup')
 if(screen==='login'&&opt==='help')act('loginHelp')
 if(screen==='sit'&&['map','calc','submit'].includes(opt))dialog(opt)
 if(opt==='methods')act('sheet:create')
 if(opt==='math')act('formula')
 if(opt==='group')act('newGroup:0')
 if(opt==='section')act('part:-1')
 if(opt==='start')act('paperOp:start')
 if(opt==='pause')act('power:1')
 if(opt==='applicant')act('candidateFile:0')
 if(opt==='session')act('session:active')
 const root=$('#formulaLayer')||$('.sheet')||app
 const title=root.querySelector('.head h2,.top h3,.top h1,h1,h2')?.innerText||screen
 const controls=[...root.querySelectorAll('button,input,select,textarea,[contenteditable=true]')].filter(el=>el.getClientRects().length).map(el=>({
  label:el.getAttribute('aria-label')||el.innerText.trim().slice(0,95)||el.labels?.[0]?.innerText||el.placeholder||el.id,
  action:el.dataset.a||undefined,field:el.id||undefined,type:el.getAttribute('role')||el.type||el.tagName.toLowerCase()
 }))
 return {page:screen,title,layer:popup||undefined,controls}
 },[who,state])
 await p.waitForTimeout(22)
 await capture(id)
 screens.push({id,role:who,...data,image:'screens/'+id+'.png'})
 if(screens.length%20===0)console.log('Rendered',screens.length)
}
for(const [n,steps] of metadata.tours.entries()){
 const name=metadata.roles[n].toLowerCase()
 await p.evaluate(n=>{
  role=n;page='home';stack=[];selectedTab=0;acct().topicLog=[]
  directoryTab=0;current=0;qi=0;entryPaper=null;acct().offered=false
  for(const p of papers){delete p.ans;p.paused=false}
  remember(prefKey('tour'),null)
  render('tab');app.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations!==Infinity).forEach(a=>a.finish())
 },n)
 await capture(name+'-home.invite')
 for(const j of steps.keys()){
  await p.evaluate(j=>act(j===0?'tourOpen':'tourNext'),j)
  await p.waitForTimeout(50)
  await capture(name+'-tour.'+String(j+1).padStart(2,'0'))
 }
 await p.evaluate(()=>act('tourEnd'))
}
console.log('Finished',variant,screens.length+27)
}finally{await b.close()}
})()
