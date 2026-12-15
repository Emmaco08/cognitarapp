const {chromium}=require('playwright'),fs=require('fs')
;(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[]})
const mobile={width:390,height:844}
const p=await b.newPage({viewport:mobile,isMobile:true,hasTouch:true})
p.setDefaultTimeout(4100)
let failures=[]
p.on('pageerror',e=>{console.log('ERR',e.message,e.stack.slice(0,240));failures.push(e.message)})
const url='https://appdesign.cognitara.net/?v=11'
if(!process.argv.includes('live'))await p.route('**/*',r=>r.fulfill({path:'public/'+(new URL(r.request().url()).pathname.slice(1)||'index.html')}))
const wait=ms=>p.waitForTimeout(ms),tap=async(...actions)=>{for(let a of actions)await p.locator('[data-a="'+a+'"]:visible').last().tap()},fill=(id,t)=>p.fill('#'+id,t)
const shot=async (n,t=700)=>{await wait(t);await p.screenshot({path:'screens/'+n+'.png'});await check(n)}
async function check(n){
 const data=await p.evaluate(()=>({w:[...document.querySelectorAll('.scroll,.sheet,.story,.foot,.top,.nav')].filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.className),txt:document.body.innerText.match(/demo|simulated|prototype|switch role|sample|explore as/i)?.[0],logo:document.querySelector('.luminary,#brand,svg use[href="#ct-mark"]')?.outerHTML}))
 if(data.w.length||data.txt||data.logo)failures.push([n,data])
}
const login=async i=>{await fill('username',['ada.okafor','chidi.eze','ife.bello'][i]);await fill('pwd',['Maple!427','Cedar!536','Elmwood!819'][i]);await tap('signin');await p.waitForSelector('.dash')}
const logout=async()=>{await tap('nav:profile','logout','leaveAccount')}
const assert=require('assert')
const click=(page,action)=>page.locator('[data-a="'+action+'"]:visible').last().tap()
const go=async(...steps)=>{for(const s of steps)if(s==='agree')await p.check('#agree');else await tap(s)}
const mode=process.argv[2]||'light',dark=mode==='dark',small=mode==='small',snap=(n,t=100)=>shot(mode+'-'+n,t)
try{
if(small)await p.setViewportSize({width:320,height:640})
await p.emulateMedia({reducedMotion:'reduce',colorScheme:dark?'dark':'light'})
await p.goto(url,{timeout:30000})
await tap('go:school');await fill('code','CT-4829A');await tap('lookup');await login(2)
await tap('go:cloud','noticeDialog');await fill('portalNotice','Call the school office.');await tap('setNotice','power:1','setPower:1','back');await logout()
await fill('username','chidi.eze');await fill('pwd','Cedar!536');await tap('signin');await p.waitForSelector('.sheet');await snap('teacherPause');assert((await p.locator('.sheet').innerText()).includes('Call the school office'))
await tap('close');await login(0);await logout();await login(2)
await tap('go:cloud','power:1','setPower:1','power:2','setPower:2','back');await logout()
await fill('username','ada.okafor');await fill('pwd','Maple!427');await tap('signin');await p.waitForSelector('.sheet');await tap('close')
await login(1);await logout();await login(2)
await tap('go:cloud','power:2','setPower:2','back','go:pendingList');await snap('pending');await tap('pendingAll','pendingAction:approve','reviewPending:approve','back')
await tap('go:entrance','go:entryInsights');await snap('ceReview');await tap('ceBatch:Approved');await fill('decisionNote','Welcome');await tap('applyDecision:Approved','back','go:decisions','newCandidate')
await fill('appName','Mary Chen');await tap('registerWalkIn','close','back','openEntry:0');await snap('ceDesk')
await tap('go:organise','part:-1');await fill('partName','Addition');await tap('savePart:-1','newGroup:2');await fill('groupName','Arithmetic');await tap('saveBundle:-1');await snap('structure')
await tap('back','go:bank');await p.check('#bankQ0');await tap('copyQuestions','toggleEntry','confirmEntry','entryCandidates','candidateFile:4','ceBegin:4','ceSession:4','ceHold','ceSession:4','ceTime:1','ceSession:4','ceForce','submitEntrance:0')
await tap('back','back','back','back','nav:papers','bulk','markPaper:3','bulkMenu','bulkOp:archive');await fill('blockReason','Needs review');await tap('doOp:archive','deskStatus:3','paper:3','paperOp:restore','doOp:restore','go:sharing','transfer','transferNow','back','back','go:releases','pickScores','setGrades:1','applyRelease:1','back')
await tap('nav:profile','go:editMe');await snap('editMe');await tap('saveMe','go:system');await snap('system');await tap('back','go:password');await snap('password')
await tap('back','go:billing');await snap('billing')
await tap('back','go:settings','go:classSetup','presets','applyClasses','back','go:identity');await snap('school');await tap('setIdentity','go:storage','legacy','mergeLegacy','back','go:importStatus','sheet:sync','sync');await wait(550);await snap('synced')
await tap('back','back','nav:copilot');await fill('ask','How can I create a maths exam?');await tap('send');await p.waitForSelector('[data-a="yesFollow:0"]');await snap('adminGuide');await tap('yesFollow:0');await p.waitForSelector('[data-a=newEntry]')
console.log('checks',mode,failures)
}catch(e){console.log(e.stack.slice(0,580));console.log((await p.locator("body").innerText()).slice(-380));await snap('problem');process.exitCode=1}
finally{await b.close()}
})()
