const $=s=>document.querySelector(s), app=$('#app'), overlay=$('#overlay'), reduce=matchMedia('(prefers-reduced-motion:reduce)')
const roles=['Student','Teacher','Admin'], profiles=[['Ada Okafor','SS 3 · Science','ada.okafor'],['Chidi Eze','Biology · SS 3','chidi.eze'],['Ife Bello','School administrator','ife.bello']]
const school='Cedar Heights College', code='CT-4829A';let term='First term · 2026/27'
let role=0, page='intro',arg='',stack=[],popup='',slide=0,loading=false,noticeTimeout,returnFocus,readNotice=false,selectedTab=0,invalid='',offline=false,clock,theme=false
let schoolName=school,access=[true,true,true],policies=[true,true,true,true], syncLog=['Biology questions updated','SS 3 class list updated'], audit=['Online session opened','Biology paper published'], pending=['Amaka Obi','Tunde Lawal'], pupils=['Ada Okafor','David John','Maryam Musa','Ifeoma Obi'],teachers=['Chidi Eze','Bola Sani','Emeka Ude'],staff=['Ife Bello'], paused=false,extraTime=0,importDone=false
const teacher=()=>role===1,student=()=>role===0,admin=()=>role===2
const txt=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icon=(s,w=21)=>s?`<svg aria-hidden="true" width="${w}" height="${w}" class="ic"><use href="#i-${s}"/></svg>`:''
const btn=(a,t,c='',label='',attrs='')=>`<button type="button" class="${c}" data-a="${txt(a)}" ${label?'aria-label="'+txt(label)+'" title="'+txt(label)+'"':''} ${attrs}>${t}</button>`
const circ=(a,i,l,c='')=>btn(a,icon(i),'circle '+c,l)
const primary=(a,t,i='arrow',c='')=>btn(a,`${t}${icon(i,20)}`,'primary '+c)
const second=(a,t,i='',c='')=>btn(a,icon(i,18)+t,'secondary '+c)
const link=(a,t,i='')=>btn(a,t+icon(i,16),'link')
const title=(t,p='')=>`<div class="title appear"><h1>${t}</h1>${p?`<p class="sub">${p}</p>`:''}</div>`
const subtitle=(t,a='',l='See all')=>`<div class="subtitle"><h3>${t}</h3>${a?link(a,l):''}</div>`
const note=(t,b='')=>`<div class="note">${b?'<b>'+b+'</b>':''}${t}</div>`
const tag=t=>`<span class="tag">${t}</span>`
const tile=(i,c='')=>`<span class="tile ${c}">${icon(i,22)}</span>`
const initials=n=>txt(n.split(' ').slice(0,2).map(x=>x[0]).join('').toUpperCase())
const avatar=n=>photoFor(n)||`<span class="avatar">${initials(n)}</span>`
const cell=(a,i,t,p='',r='')=>{let html=(i?.startsWith('<')?i:i?tile(i):'')+`<span class="grow"><b>${t}</b>${p?'<small>'+p+'</small>':''}</span>`+(r||(a?icon('chevron-right',17):''));return a?btn(a,html,'cell appear'):`<div class="cell appear">${html}</div>`}
const field=(label,id,v='',pl='',typ='text',extra='')=>`<label for="${id}">${label}</label><input id="${id}" type="${typ}" value="${txt(v)}" placeholder="${txt(pl)}" autocomplete="off" ${extra}>`
const select=(l,id,options,v='')=>`<label for="${id}">${l}</label><select id="${id}">${options.map(o=>`<option ${o==v?'selected':''}>${txt(o)}</option>`).join('')}</select>`
const check=(t,id,checked=false)=>`<label class="check"><input type="checkbox" id="${id}" ${checked?'checked':''}><span>${t}</span></label>`
const toggle=(a,t,p,v)=>btn(a,`<span class="grow"><b>${t}</b><small>${p}</small></span><span class="switch"></span>`,'toggle '+(v?'on':''),'',`role="switch" aria-checked="${v}"`)
const tabs=(a,opts,idx)=>`<div class="tabs" style="--idx:${idx};--count:${opts.length}">${opts.map((x,i)=>btn(a+':'+i,x,idx==i?'on':'','',`aria-pressed="${i==idx}"`)).join('')}</div>`
const chart=(data,labels)=>`<div class="chart">${data.map((v,i)=>`<div class="${v===Math.max(...data)?'hot':''}" style="--h:${v}%;animation-delay:${i*.05}s" title="${v}" aria-label="${labels[i]||"Score"} ${v}"></div>`).join('')}</div><div class="labels">${labels.map(t=>'<small>'+t+'</small>').join('')}</div>`
const progress=n=>`<div class="progress"><span style="width:${n}%"></span></div>`
const stats=(...data)=>`<div class="stats">${data.map(([n,t,a])=>{let s=`<strong>${n}</strong><small>${t}</small>`;return a?btn(a,s):'<div>'+s+'</div>'}).join('')}</div>`
const gap='<div class="gap"></div>', sep='<div class="sep"></div>'
const screenTop=(name,right='',back='back')=>`<div class="top">${circ(back,'chevron-left','Back')}<h3>${name}</h3>${right||'<span style="width:42px"></span>'}</div>`
const frame=(header,body,footer='',c='')=>`<section class="screen ${c}">${header}<div class="scroll">${body}</div>${footer}</section>`
const foot=s=>`<div class="foot">${s}</div>`
const sub=(header,body,footer='',right='',back='back')=>frame(screenTop(header,right,back),body,footer?foot(footer):'')
const navLinks=()=>[[['home','home','Home'],['exams','doc','Exams'],['results','chart','Results'],['profile','user','Profile']],[['home','home','Home'],['papers','doc','Papers'],['copilot','activity','Copilot'],['classes','users','Classes'],['profile','user','Profile']],[['home','home','Home'],['papers','doc','Papers'],['copilot','activity','Copilot'],['people','users','People'],['profile','user','Profile']]][role]
function nav(){
 const links=navLinks(),pos=links.findIndex(v=>v[0]===page)
 return `<nav class="nav" style="--place:${(pos+.5)/links.length}">${links.map(([p,i,t])=>btn('nav:'+p,(p==='copilot'?'<span class="copNav">'+waveIcon()+'</span>':icon(i,22))+t,p===page?'on':'','',page===p?'aria-current="page"':'')).join('')}</nav>`
}
function root(t,content,act='',desc=''){
 return frame(`<div class="top pageHead"><div class="grow"><h1>${t}</h1>${desc?`<p>${desc}</p>`:''}</div>${act||circ('sheet:alerts','bell','Notifications',readNotice||!acct().alerts?'':'dot')}</div>`,content,nav())
}
function toast(msg){
 const el=$('#notice');el.className='';el.textContent=msg;el.classList.add('show');clearTimeout(noticeTimeout);noticeTimeout=setTimeout(()=>el.classList.remove('show'),2450)
}
function dismiss(){
 if(!popup||offline)return
 if(reduce.matches)return close()
 if(popup==='message')return close()
 const panel=$('.sheet')
 if(!panel)return
 const a=panel.animate([{transform:getComputedStyle(panel).transform},{transform:'translateY(105%)'}],{duration:210,easing:'cubic-bezier(.45,0,.8,.4)'})
 overlay.animate([{opacity:1},{opacity:0}],{duration:215,easing:'ease-in'})
 a.onfinish=()=>{if(panel.isConnected)close()}
}
function clearNotice(){
 clearTimeout(noticeTimeout)
 $('#notice').className=''
}
function close(){
 popup='';overlay.innerHTML='';app.inert=false
 if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true})
 returnFocus=null
}
function sheet(k,t,s){
 if(!popup)returnFocus=document.activeElement
 clearNotice();popup=k;app.inert=true
 overlay.innerHTML=`<section class="sheet" data-kind="${k}" role="dialog" aria-modal="true" aria-label="${txt(t)}"><div class="head"><h2>${t}</h2>${k==='offline'?'':circ('close','x','Close')}</div>${s}</section>`
 decorateSheet(k);mountFields(overlay)
 $('.sheet button')?.focus({preventScroll:true})
}
function change(line){if(typeof logActivity==='function')logActivity(line);syncLog.unshift(line);audit.unshift(line);importDone=false}
function go(p,x='',mode='push'){
 if(loading)return
 if(!canVisit(p))return
 if(mode==='push')stack.push([page,arg,selectedTab,$('.scroll')?.scrollTop||0])
 if(mode==='root')stack=[]
 if(page==='intro'&&p==='school'){remember('opened','yes');mode='root';stack=[]}
 const bridge=artworkExit(page,p)
 const old=page;page=p;arg=x;selectedTab=0;invalid='';close();render(mode==='root'&&old!=='login'?'tab':'next');bridge?.()
}
function back(){
 if(popup)return close()
 if(page==='login'&&stack.length===0)return act('changeSchool')
 if(!stack.length)return go(['school','login','pending','register'].includes(page)?'login':'home','','root')
 let y;[page,arg,selectedTab,y]=stack.pop();render('back');if($('.scroll'))$('.scroll').scrollTop=y
}
function repaint(){const y=$('.scroll')?.scrollTop||0;render('still');if($('.scroll'))$('.scroll').scrollTop=y}
function motion(el,frames,ms=400,delay=0){
 if(!reduce.matches&&el)el.animate(frames,{duration:ms,delay,easing:'cubic-bezier(.18,.84,.22,1)',fill:'backwards'})
}
function render(style='next'){
 if(style!=='still')clearNotice()
 const oldNav=$('.nav')?.style.getPropertyValue('--place')
 app.classList.toggle('principal',admin());app.classList.toggle('faculty',teacher()||isEntrance())
 const view=principalView()??facultyView()??designView()??studioView()??common()??(student()?studentScreen():staffScreen())
 app.innerHTML=view
 $('#glass').classList.toggle('inStory',page==='intro')
 scene=page==='intro'?runScene($('.universe canvas')):null
 document.querySelector('meta[name="theme-color"]').content=theme?'#141414':'#ffffff'
 if(style==='tab'&&oldNav&&$('.nav')){
  const bar=$('.nav'),place=bar.style.getPropertyValue('--place')
  bar.style.setProperty('--place',oldNav);void bar.offsetWidth;bar.style.setProperty('--place',place)
 }
 if(style==='still')app.getAnimations({subtree:true}).filter(a=>a.effect.getTiming().iterations!==Infinity).forEach(a=>a.finish())
 else if(page==='intro'){
 }else motion($('.scroll'),[{opacity:.12,transform:style==='tab'?'translateY(12px)':`translateX(${style==='back'?'-':''}32px)`},{opacity:1,transform:'none'}],375)
 if(style!=='still' && page==='home'){
  motion($('.hero img'),[{opacity:0,transform:'translate(45px,12px) rotate(12deg)'},{opacity:1,transform:'none'}],720,95)
  document.querySelectorAll('.stats button').forEach((b,i)=>motion(b,[{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],440,100+i*45))
 }
 if(page==='sit' && style!=='still'&&!held(exam()))document.querySelectorAll('.option').forEach((b,i)=>motion(b,[{opacity:0,transform:'translateY(11px)'},{opacity:1,transform:'none'}],330,60+i*33))
 afterPage(style);principalMotion(style)
}
function accessIssue(){sheet('denied','Access paused',note(txt(schoolName)+' has paused '+(!access[0]?'online':roles[role].toLowerCase())+' access. '+txt(schoolRules.notice||'Contact your administrator to continue.'))+primary('close','Got it',''))}
function common(){
 if(page==='intro'){
 return onboarding()
 }
 if(page==='register')return sub('Student registration',title('Join your class',txt(schoolName)) + field('Full name','name','','Your full name')+field('Username','username','','Choose a username')+select('Class','class',['SS 3','SS 2','SS 1','JSS 3'])+select('Specialisation','spec',['Science','Arts','Commercial'])+field('Password','registerPw','','8 or more characters','password')+note('Your administrator needs to approve your account.'),primary('register','Request approval'))
 if(page==='pending')return sub('Registration',gap+tile('clock')+title('Awaiting approval','Your registration is with the school administrator. Sign in once your account has been approved.'),primary('go:login','Back to sign in'))
 if(page==='home')return home()
 if(page==='profile'&&student())return studentProfile()
 if(page==='profile'){
 let extra=student()?cell('go:summary','trend','Academic standing','Released results this term'):cell('go:analytics','chart',admin()?'School analytics':'Class analytics')+cell('go:reports','trophy','Results & grades')+cell('go:entrance','grad','Common Entrance')+cell('go:jamb','layers','JAMB CBT builder')+cell('go:live','activity','Live support')
 if(admin())extra+=cell('go:cloud','server','School cloud','Access and desktop imports')+cell('go:settings','settings','School settings')+cell('go:logs','book','Activity & warnings')+cell('go:billing','key','Licence & backups')
 return root(admin()?'More':'Profile',profileCard()+extra+toggle('theme','Dark appearance','Monochrome theme',theme) +cell('logout','logout','Sign out'))
 }
}
function home(){
 const [n,c]=profiles[role]
 let h=`<div class="top">${btn('nav:profile',avatar(n),'','Profile')}<div class="grow"><b>${txt(schoolName)}</b><small>${c}</small></div>${circ('sheet:alerts','bell','Notifications',readNotice||!acct().alerts?'':'dot')}</div>`
 return frame(h,`<div class="appear"><div class="micro">${new Date().toLocaleDateString('en-GB',{weekday:'long',day:'numeric',month:'long'})}</div><h1>Good ${greeting()}, ${txt(n.split(' ')[0])}.</h1></div>`+(student()?studentHome():staffHome()),nav(),'dash')
}
function commonSheet(k){
 const data={
 id:['Your School ID',note('Enter the ID supplied by your school administrator. Your school must enable online access before you can sign in.')+primary('close','Got it','')],
 alerts:['Notifications',student()?cell('nav:results','trophy','Results updated','Check your academic transcript')+cell('nav:exams','doc','Exam room','Check available papers'):cell('nav:papers','doc','Papers updated',txt(audit[0]))+cell('go:live','activity','Live support','Review active sessions')],

 }
 if(data[k]){if(k==='alerts'){readNotice=true;$('.dot')?.classList.remove('dot')}sheet(k,...data[k]);return true}
}
