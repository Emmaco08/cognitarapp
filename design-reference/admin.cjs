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
await snap('dashboard')
await tap('go:cloud');await snap('access')
await tap('power:1');await snap('power')
await tap('setPower:1','power:1','setPower:1','back','nav:papers');await snap('papers')
await tap('paper:3');await snap('details')
assert(!await p.locator('[data-a=addQ]').count())
await tap('paperRead');await snap('reader')
await tap('back','tryPaper','tryAnswer:1');await snap('trial')
await tap('back','examRules','ruleSave','paperOp:start');await snap('launch')
await tap('doOp:start','paperOp:stop','doOp:stop','go:sharing');await snap('share')
await tap('share','back','back','go:entrance');await snap('entrance')
await tap('go:decisions');await snap('decisions')
await tap('candidateFile:0');await snap('candidate')
await tap('close','back','go:cutoff');await snap('cutoff')
await tap('back','go:delegates');await snap('delegates')
await tap('back','newEntry');await fill('ceTitle','Autumn intake');await snap('entryform')
await tap('saveEntry','addQ');await fill('edit-question','Calculate ');await tap('formula')
await fill('fx0','18');await fill('fx1','6');await tap('insertFormula')
for(let j=0;j<4;j++)await fill('edit-opt'+j,''+(3+j))
await tap('correct:0');await snap('question');await tap('saveQ');await snap('entrydesk')
await tap('toggleEntry','confirmEntry');await snap('started')
await tap('back','back','nav:people');await snap('people')
await tap('peopleMode:1','personOpen:0');await snap('person')
await tap('back','newPerson');await snap('teacher')
await tap('back','nav:profile');await snap('profile')
await tap('go:settings');await snap('settings')
await tap('go:grading');await snap('grading')
await tap('editScheme:1');await snap('bands')
await tap('saveScheme:apply','back','go:rules');await snap('rules')
await tap('setRules','go:subjects','courseEdit');await fill('courseName','French');await tap('courseSave','back','back','go:reports');await snap('reports')
await tap('viewScript:0');await snap('result')
await tap('releaseOne','confirmRelease','back','back','go:analytics');await snap('analytics')
await tap('back','go:usage');await snap('usage')
await tap('back','go:live');await snap('live')
await tap('session:active');await snap('session')
await tap('close','allConfirm','pauseAll','allConfirm','pauseAll','back','go:backups','makeSnap');await snap('backups')
await tap('back','nav:copilot');await snap('adminAi')
await logout()
console.log('checks',mode,failures)
}catch(e){console.log(e.stack.slice(0,580));console.log((await p.locator("body").innerText()).slice(-380));await snap('problem');process.exitCode=1}
finally{await b.close()}
})()
