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
await tap('go:school');await fill('code','CT-4829A');await tap('lookup');await p.waitForSelector('#pwd')
await snap('gate')
await tap('signin');assert(await p.locator('#username[aria-invalid]').count())
await fill('username','ada.okafor');await fill('pwd','not this one');await tap('signin')
await p.waitForSelector('#pwd[aria-invalid]');await snap('wrong')
assert.equal(await p.inputValue('#pwd'),'');assert.equal(await p.inputValue('#username'),'ada.okafor')
await tap('loginHelp');await snap('recovery');await tap('close')
for(const [role,num] of [7,8,9].entries()){
 await login(role);await snap('home'+role)
 await tap('tourOpen')
 for(let i=0;i<num;i++){
 if(i===1)await tap('tourBack','tourNext')
 await snap('tour'+role+i,60)
 let data=await p.evaluate(()=>{const s=document.querySelector('.spot').getBoundingClientRect(),c=document.querySelector('.coach').getBoundingClientRect()
 return [s.width,s.height,c.bottom,c.top,Math.max(c.top-s.bottom,s.top-c.bottom)]})
 if(data[0]<50||data[1]<35||data[2]>p.viewportSize().height||data[3]<1||data[4]<4)failures.push([role,i,data])
 await tap(i===num-1?'tourEnd':'tourNext')
 }
 await tap('nav:profile');await snap('profile'+role)
 await tap('tourOpen','tourSkip')
 assert.equal(await p.locator('#app').getAttribute('data-page'),'profile')
 await tap('nav:home');assert(!await p.locator('.firstVisit').count())
 if(role){
 await tap('nav:copilot');await snap('welcome'+role)
 const first=await p.innerText('.starters')
 await tap('moreIdeas');assert.notEqual(await p.innerText('.starters'),first)
 await fill('ask',role===1?'Draft 3 questions on Biology':'Review the common entrance cutoff for applicants')
 await tap('send');await p.waitForSelector('.turn .reply');await tap('newChat');await snap('smart'+role)
 assert((await p.innerText('.pickHead')).includes('recent'))
 assert.notEqual(await p.innerText('.starters'),first)
 await p.reload();await p.waitForSelector('.dash');await tap('nav:copilot')
 assert((await p.innerText('.pickHead')).includes('recent'))
 await tap('nav:profile','go:memory','remember','back','nav:copilot')
 assert.equal(await p.innerText('.starters'),first)
 }
 await logout()
}
if(failures.length)process.exitCode=1
console.log('checks',mode,failures)
}catch(e){console.log(e.stack.slice(0,580));console.log((await p.locator("body").innerText()).slice(-380));await snap('problem');process.exitCode=1}
finally{await b.close()}
})()
