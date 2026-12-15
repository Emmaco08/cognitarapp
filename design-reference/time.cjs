const {chromium}=require('playwright')
;(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[]})
try{
const p=await b.newPage({viewport:{width:320,height:640},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
p.on('pageerror',e=>console.log('ERROR',e.message))
await p.route('**/*',r=>r.fulfill({path:'public/'+(r.request().url().endsWith('.js')?'equations.js':'index.html')}));await p.goto('http://localhost/')
await p.evaluate(()=>document.fonts.ready)
const assert=require('assert')
const labels=await p.evaluate(()=>{
 const all=[1,5,7,11,12,16,17,23].map(h=>welcomeTime(h))
 role=1;page='copilot';render('still')
 return all
})
assert.deepEqual(labels,['Still up','Early bird','Good morning','Good morning','Good afternoon','Good afternoon','Good evening','Good evening'])
for(const [h,id] of [[5,'early'],[8,'morning'],[14,'afternoon'],[18,'evening']]){
 await p.setViewportSize({width:390,height:844})
 await p.evaluate(h=>{Date.prototype.getHours=()=>h},h)
 await p.evaluate(()=>{page='copilot';role=1;render('still')})
 await p.screenshot({path:'screens/'+id+'.png'})
}
await p.emulateMedia({reducedMotion:'no-preference'})
await p.evaluate(()=>{page='copilot';render('still')})
const old=await p.innerText('.hello h1')
await p.waitForFunction(old=>document.querySelector('.hello h1').innerText!==old,old,{timeout:14000}).catch(async e=>console.log(await p.evaluate(()=>[reduce.matches,document.hidden,popup,document.activeElement.id,promptClock,document.querySelector('#ask').value])))
assert.notEqual(await p.innerText('.hello h1'),old)
await p.evaluate(()=>{go('home','','root');act('tourOpen')})
await p.waitForTimeout(800);await p.keyboard.press('ArrowRight')
await p.waitForTimeout(600);assert((await p.innerText('.coachBar')).includes('2 / 8'))
await p.keyboard.press('Escape');assert(!await p.locator('#walk').count())
console.log('Greeting boundaries, active prompt transition, keyboard tour and dismiss passed')
}finally{await b.close()}
})()
