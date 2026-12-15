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
 const data=await p.evaluate(()=>({w:[...document.querySelectorAll('.scroll,.sheet,.story,.foot,.top,.nav')].filter(x=>x.scrollWidth>x.clientWidth+2).map(x=>x.className),txt:document.body.innerText.match(/demo|simulat|prototype|switch role|sample|explore as/i)?.[0],logo:document.querySelector('.luminary,#brand,svg use[href="#ct-mark"]')?.outerHTML}))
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
await tap('go:school');await fill('code','CT-4829A');await tap('lookup');await login(1)
await tap('nav:copilot');await snap('welcome')
await tap('commands');await snap('tools');await tap('toolTab:1');await snap('toolFilter')
await tap('skill:generate');await snap('inline');await tap('sendForm:0');await p.waitForSelector('[data-a="reviewPlan:1"]');await snap('proposal')
await tap('reviewPlan:1','approvePlan');await snap('work',720);await p.waitForSelector('[data-a="openPlan:1"]');await snap('completed')
await tap('auditCreated');await p.waitForSelector('[data-a="yesFollow:2"]');await snap('audit')
await tap('noFollow:2');await fill('ask','How do I import an exam?');await tap('send')
await p.waitForSelector('[data-a="yesFollow:3"]');await snap('yn')
await tap('yesFollow:3');await p.waitForSelector('#paste');await tap('back')
const hold=async selector=>{const el=p.locator(selector).last();await el.scrollIntoViewIfNeeded();const pos=await el.boundingBox();await p.mouse.move(pos.x+12,pos.y+15);await p.mouse.down();await wait(540);await p.mouse.up()}
await hold('.bubble');await snap('hold');await tap('saveText');await hold('.reply');await tap('selectText');await snap('select');await tap('close')
await hold('.reply');await tap('replyText');await snap('quote')
await fill('ask','/brief');await tap('send');await p.waitForSelector('[data-a="copyReply:4"]');await snap('paths')
await tap('chatMenu');await snap('menu');await tap('threadMore:0','threadPin','newChat','planWizard');await snap('form')
await tap('chatMenu','thread:1');await snap('thread')
await tap('nav:papers','paper:3','addQ');await fill('edit-question','Find the value of ');await tap('formula')
await fill('fx0','18');await fill('fx1','6');await snap('builder')
await tap('insertFormula');await snap('rendered')
await tap('fxOpen:opt0','insertFormula')
await p.locator('#edit-opt0 .inlineMath').click();await fill('fx0','9');await fill('fx1','3');await tap('insertFormula')
await fill('edit-opt1','2');await fill('edit-opt2','5');await fill('edit-opt3','8');await tap('correct:0');await snap('option')
assert.equal(await p.locator('#edit-opt0 math').count(),1)
assert(!(await p.locator('#app').innerText()).includes('frac'))
await tap('saveQ','editQ:2')
assert.equal(await p.locator('#edit-opt0 math').count(),1)
await tap('inspectQ');await snap('verify')
console.log('checks',mode,failures)
}catch(e){console.log(e.stack.slice(0,580));await snap('problem');process.exitCode=1}
finally{await b.close()}
})()
