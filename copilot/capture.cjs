const {chromium}=require('playwright'),fs=require('fs'),url=require('url')
process.chdir(__dirname)
const scenes=require('./scenes.json')
;(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',args:['--no-sandbox']})
let bad=0
try{
for(const [width,height,theme] of [[390,844,'light'],[390,844,'dark'],[320,640,'light'],[430,932,'dark']]){
const p=await b.newPage({viewport:{width,height},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
await p.route('http://localhost/**',r=>r.fulfill({path:'index.html'}))
const ref='reference/'+theme
fs.mkdirSync(ref,{recursive:true})
p.on('pageerror',e=>{console.log(p.url(),e.message,e.stack);bad++})
const all=[]
for(const scene of scenes){
const id=scene.role+'-'+scene.state
if(process.argv.length>2&&!process.argv.includes(scene.state))continue
await p.goto('http://localhost/'+scene.link.replace('#','&view='+scene.state+'#').replace('theme=light','theme='+theme))
await p.evaluate(()=>document.fonts.ready)
await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
const detail=await p.evaluate(({state})=>{
const root=document.querySelector('#modal').children.length?'#modal':'#main'
const $=s=>Array.from(document.querySelectorAll(s))
const issues=$('use').filter(i=>!document.querySelector(i.getAttribute('href'))).map(i=>'missing '+i.getAttribute('href'))
for(const e of $('#scroll,.sheet,.card,.welcome,#main,.drawer,#compose,.asset,.bubble'))if(e.scrollWidth>e.clientWidth+2)issues.push(e.className+' Δ'+(e.scrollWidth-e.clientWidth))
if(!document.querySelector('#top').children.length)issues.push('blank')
if(state==='start'&&document.querySelector('.cloud canvas')?.dataset.shape!=='robot')issues.push('robot missing')
if(state==='short'&&document.querySelector('.bubble')?.innerText!=='Hu')issues.push('short fixture')
for(const el of $('.turn')){
 const r=el.getBoundingClientRect(),b=el.querySelector('.bubble').getBoundingClientRect(),a=el.querySelector('.reply').getBoundingClientRect()
 if(Math.abs(b.right-r.right)>1||b.width>r.width*.88+1)issues.push('bubble alignment')
 if(Math.abs(a.left-r.left)>1||b.bottom>a.top+1)issues.push('reply alignment')
}
for(const e of $('.portalCard,.decision button,.choices,.portalGrid,.reply,.by,.turn,.title')){
 if(e.scrollWidth>e.clientWidth+1)issues.push('overflow '+e.className)
}
for(const e of $('.portalGrid')){
 if(e.children.length>2||!e.children.length)issues.push('suggestion count')
 if(e.children.length===2&&e.children[0].getBoundingClientRect().right>=e.children[1].getBoundingClientRect().left)issues.push('card overlap')
}
for(const e of $('.decision')){
 const options=e.querySelectorAll('button')
 if(Array.from(options,b=>b.innerText).join(',')!=='Yes,No'||Math.abs(options[1].getBoundingClientRect().right-e.getBoundingClientRect().right)>1)issues.push('decision alignment')
}
for(const e of $('[data-do^="tool:"]'))if(!tool(e.dataset.do.split(':')[1]))issues.push('tool out of role '+e.dataset.do)
for(const e of $('canvas')){
 const ctx=e.getContext('2d')
 if(!e.width||!e.height||!ctx.getImageData(0,0,e.width,e.height).data.some(n=>n))issues.push('empty particles')
}
if(state==='remediate'&&!$('.decision').length)issues.push('decision missing')
if(['general','short'].includes(state)&&$('.portalCard').length!==2)issues.push('pair missing')
const layers=$(root+' :is(button,input,textarea,h1,h2,h3,h4,.box,.hello,.work,.card,.sheet,.drawer,.note,.paper,.gridbox,.idea,.tile,canvas,.emblem)').map(e=>{
 const {x,y,width,height}=e.getBoundingClientRect(),s=getComputedStyle(e)
 return [e.dataset.do||e.id||e.className||e.tagName,e.getAttribute('aria-label')||e.innerText?.slice(0,70)||'',[x,y,width,height].map(Math.round),s.fontSize,s.fontWeight,s.borderRadius]
})
return {issues,layers}
},scene)
if(detail.issues.length){console.log(width,id,detail.issues.join(' '));bad++}
if(width===390){
await p.screenshot({path:ref+'/'+id+'.png'})
all.push({id,layers:detail.layers})
}
}
if(width===390&&process.argv.length===2)fs.writeFileSync(ref+'/frames.json',JSON.stringify(all)+'\n')
await p.close()
console.log(width,height,theme,'checked',bad,'issues')
}
}finally{await b.close()}
if(bad)process.exitCode=1
})()
