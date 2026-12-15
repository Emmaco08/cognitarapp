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
const mode=process.argv[2]||'light',short=mode==='small',dark=mode!=='light',motionMode=mode==='animated'
const snap=(name)=>shot(mode+'-'+name,motionMode?720:85)
try{
if(short)await p.setViewportSize({width:320,height:640})
await p.emulateMedia({reducedMotion:motionMode?'no-preference':'reduce',colorScheme:dark?'dark':'light'})
await p.goto(url,{timeout:26000})
await tap('go:school','sheet:id');await snap('help')
assert.equal(await p.locator('.sheet .primary svg').count(),0)
await tap('close');if(motionMode)await wait(360)
await fill('code','CT-4829A');await tap('lookup');await login(0)
await go('brief:0','agree','start','answer:1');await snap('answer')
assert.equal(await p.locator('.option.on svg').count(),0)
assert.equal(await p.locator('.option.on').getAttribute('aria-pressed'),'true')
await tap('sheet:calc','key:9','key:×','key:9','key:=');await snap('calc')
assert.equal(await p.innerText('#display'),'81')
assert.equal(await p.locator('[data-a=calcHistory],.screenNum button').count(),0)
await tap('key:C','key:2','key:+','key:6','key:×','key:4','key:=')
assert.equal(await p.innerText('#display'),'26')
await tap('key:C','key:9','key:÷','key:0','key:=');assert.equal(await p.innerText('#display'),'Error')
await tap('key:5','key:0','key:+','key:2','key:0','key:%','key:=');assert.equal(await p.innerText('#display'),'60')
await tap('close','sheet:submit','submit','nav:home')
await go('brief:2','agree','start','answer:2','sheet:submit','submit','nav:home')
await go('brief:1','agree','start','answer:0','sheet:leave','nav:home','nav:exams')
await snap('active');assert.equal(await p.locator('.clearSky').count(),0)
await tap('tab:1','brief:1','start','sheet:submit','submit','nav:home');await snap('done')
assert.equal(await p.locator('.clearSky').count(),1)
await tap('nav:exams');await snap('empty')
await p.locator('.clearSky button').tap()
assert.equal(await p.locator('.scroll .cell').count(),6)
await tap('nav:home');await p.locator('.clearSky button').tap();await p.waitForSelector('.performance')
console.log('checks',mode,failures)
}catch(e){console.log(e.stack.slice(0,490));await snap('issue');process.exitCode=1}
finally{await b.close()}
})()
