const $=s=>document.querySelector(s), all=s=>Array.from(document.querySelectorAll(s)), scrollPane=$('#scroll'),modal=$('#modal')
const params=new URLSearchParams(location.search),admin=params.get('role')==='admin',role=admin?'admin':'teacher',first=admin?'Ife':'Chidi'
const embedded=parent!==window, demoKey=location.hash.slice(1)
const text=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icon=(n,w=20)=>`<svg width="${w}" height="${w}" aria-hidden="true"><use href="#i-${n}"/></svg>`
const flower=`<svg viewBox="0 0 32 32" width="28" height="28" aria-hidden="true" stroke-width="1.65">${Array.from({length:6},(_,j)=>`<ellipse cx="16" cy="9.5" rx="4.65" ry="7.3" transform="rotate(${60*j} 16 16)" style="animation-delay:${j*39}ms"/>`).join('')}</svg>`
const btn=(a,body,cl='',label='',attrs='')=>`<button type="button" data-do="${text(a)}" class="${cl}" ${label?'aria-label="'+text(label)+'"':''} ${attrs}>${body}</button>`
const ic=(a,n,label,cl='',size=20)=>btn(a,icon(n,size),'icon '+cl,label)
const act=(a,t,sub=false)=>btn(a,t,'action '+(sub?'pale':''))
const pair=(a,t,b,s)=>`<div class="pair">${act(a,t,true)+act(b,s)}</div>`
const line=(a,n,t,s='',suffix='',j=0)=>btn(a,`<span class="tile">${icon(n)}</span><span class="grow">${t}${s?'<small>'+s+'</small>':''}</span>${suffix||icon('chevron-right',16)}`,'line','',`style="--d:${min(j,8)*32}ms"`)
const idea=(a,n,t,j=0)=>btn(a,`<span class="tile">${icon(n,18)}</span><span class="grow">${text(t)}</span>${icon('arrow-up-right',17)}`,'idea','',`style="--d:${j*60}ms"`)
const toggle=(a,n,t,v,s='')=>line(a,n,t,s,`<span class="tick ${v?'yes':''}" role="switch" aria-label="${text(t)}" aria-checked="${v}"></span>`)
const input=(id,l,v='',ph='',type='text')=>`<label>${l}<input autocomplete="off" id="${id}" type="${type}" value="${text(v)}" placeholder="${text(ph)}"></label>`
const val=id=>$('#'+id)?.value.trim()||''
const section=t=>`<div class="section">${t}</div>`,gap='<div class="space"></div>'
const pill=(a,t,on=false)=>btn(a,t,'pill'+(on?' on':''))
const note=t=>`<div class="note">${t}</div>`
const search=(id,ph,v='')=>`<div class="search">${icon('search',18)}<input type="search" id="${id}" placeholder="${ph}" aria-label="${ph}" value="${text(v)}"></div>`
const fade=(el,frames,d=300)=>!reduced.matches&&el?.animate(frames,{duration:d,easing:'cubic-bezier(.18,.84,.22,1)'})
let theme=params.get('theme')==='dark'||(!params.has('theme')&&matchMedia('(prefers-color-scheme:dark)').matches)
function paintTheme(){document.documentElement.classList.toggle('dark',theme);$('meta[name=theme-color]').content=theme?'#131313':'#fff'}
paintTheme()
let toastTimer, focusBack, gesture, busy=false, timer, question='', active='',origin=null,replyQuote='',draft='',modes=[],files=[],typing=false,history=[],cursor=-1,turns=[],pending='',lastAction='',noMemory=false,allowLearn=true,allowRecall=true,subject='Biology',grade='SS 3',preference='Use a short table for results.',privateMode=false,web=false, filtered='',saved=['Make a marking guide','Compare recent scores'],suggestionSet=0,chosen=0,topic='table',policy='auto',learner='Amara Obi',login='amara.obi',pendingAccess=false
let title='Copilot', greeting=0,menuIndex=0
function toast(t){clearTimeout(toastTimer);$('#notice').textContent=t;$('#notice').className='show';toastTimer=setTimeout(()=>$('#notice').className='',2400)}
function openPanel(html){
 if(!modal.firstChild)focusBack=document.activeElement
 $('#main').inert=true
 modal.innerHTML='<div class="veil" data-do="close"></div>'+html
 $('#main').classList.toggle('aside',!!$('.drawer'))
 const panel=modal.lastElementChild;panel.tabIndex=-1;panel.focus({preventScroll:true})
}
function sheet(t,body,page=false,back=''){
 openPanel(`<section class="sheet ${page?'modalPage':''}" role="dialog" aria-modal="true" aria-label="${text(t)}">${page?'':'<div class="grip"></div>'}<div class="title">${back?ic(back,'chevron-left','Back','sm quiet'):''}<h2>${t}</h2>${ic('close','x','Close','sm quiet',18)}</div><div class="inner">${body}</div></section>`)
}
function closePanel(now=false){
 const panel=modal.lastElementChild
 $('#main').classList.remove('aside')
 const finish=()=>{if(modal.lastElementChild!==panel)return;modal.replaceChildren();$('#main').inert=false;if(focusBack?.isConnected&&focusBack.id!=='ask')focusBack.focus({preventScroll:true})}
 if(!panel||now||reduced.matches){finish();return}
 const end=panel.matches('.drawer')?'translateX(-105%)':panel.matches('.menu')?'scale(.92)':'translateY(106%)'
 fade($('.veil'),[{opacity:1},{opacity:0}],210)
 panel.animate([{transform:getComputedStyle(panel).transform},{transform:end,opacity:.3}],{duration:210,easing:'cubic-bezier(.45,0,.8,.4)',fill:'forwards'}).onfinish=finish
}
function header(){
 $('#top').innerHTML=ic('library','sidebar','Chat menu')+btn('settings',privateMode?'Private chat':title+icon('chevron-down',14),'center','Copilot settings')+ic('new','edit','New chat')
}
function nav(){
 const slots=[['home','Home','home'],['papers','Papers','doc'],['copilot','Copilot',''],admin?['people','People','users']:['classes','Classes','users'],['profile','Profile','user']]
 $('#nav').innerHTML=slots.map(([k,t,n])=>btn('nav:'+k,(n?icon(n,21):'<span class="emblem">'+flower+'</span>')+t,n?'':'pilot')).join('')
}
const tools=[
 ['draft','file-plus','Plan a paper','Exams','Choose a class and question mix','teacher'],
 ['scan','scan','Scan questions','Exams','Extract questions from a photo or PDF','teacher'],
 ['table','chart','Compare results','Insights','See how each class performed'],
 ['research','globe','Search the web','Research','Find sources and check key claims'],
 ['student','user','Register a student','People','Check class and sign-in details'],
 ['ready','check-circle','Check a paper','Exams','Find unclear choices and missing keys','teacher'],
 ['parallel','layers','Make a second version','Exams','Prepare a parallel paper','teacher'],
 ['ce','grad','Common Entrance','Exams','Review an entrance paper','admin'],
 ['approval','users','Review registrations','People','Check pending applications','admin'],
 ['brief','clock','Daily briefing','Insights','See what needs attention'],
 ['remediate','book','Build a revision plan','Insights','Use recent assessment trends','teacher'],
 ['support','activity','Live support','Insights','Review active sittings'],
 ['school','settings','School activity','Insights','Find changes in access and enrolment','admin']
].filter(t=>!t[5]||t[5]===role)
const tool=k=>tools.find(t=>t[0]===k)
extras()
const suggestions={draft:'Plan a Biology paper',scan:'Turn a photo into questions',table:'Compare my class results',research:'Find sources for a lesson',student:'Register a new student',ready:'Review my latest draft',parallel:'Create a second paper',ce:'Review Common Entrance',approval:'Check pending registrations',brief:'Show my daily briefing',support:'Check live exams',school:'Summarise school activity',remediate:'Plan a revision session'}
function ideas(){
 const list=admin?['approval','table','ce','school','student','research','support','brief']:['draft','table','scan','ready','research','student','brief','remediate','parallel']
 if(!privateMode&&allowLearn&&topic&&tool(topic)&&suggestionSet>0&&list.includes(topic)){list.push(...list.splice(list.indexOf(topic),1))}
 return `<div class="spread"><span class="kicker">${privateMode?'Quick starts':suggestionSet?'More ideas':'Suggested for you'}</span>${btn('refresh',icon('refresh',14)+'Refresh','','Refresh suggestions')}</div>`+[0,1,2].map((_,i)=>{const k=list[(suggestionSet*3+i)%list.length];return idea('tool:'+k,tool(k)[1],suggestions[k],i)}).join('')
}
const copySets=[['What shall we','explore?'],['Where do we','begin?'],['What’s on','your mind?'],['Ready to','dive in?'],['What’s next','for class?'],['How can I','help today?'],['Shall we','get started?'],['What can we','solve?']]
function welcome(){
 const h=new Date().getHours(),sal=h<5?'Still up':h<7?'Early bird':h<12?'Good morning':h<17?'Good afternoon':'Good evening'
 const label=[sal+', '+first+(h<5?'?':'.'),'Welcome back, '+first+'.','Hello, '+first+'.','Hi, '+first+'.'][greeting%4],pair=copySets[greeting%copySets.length]
 scrollPane.innerHTML=`<section class="welcome"><button class="cloud" data-do="morph" aria-label="Change particle shape"><canvas></canvas></button><div class="hello">${privateMode?'Private chat · Memory off':label}</div><h1><span>${pair[0]}</span><br><span style="--d:75ms"><i>${pair[1]}</i></span></h1><section class="ideas">${ideas()}</section></section>`
 cloud($('.cloud canvas'),artNames[chosen%artNames.length])
}
function composer(){
 $('#compose').innerHTML=`<div class="box"><div id="attached"></div><textarea id="ask" rows="1" placeholder="${web?'Search the web…':'Ask Copilot…'}" aria-label="Message Copilot">${text(draft)}</textarea><div class="tools">${ic('plus','plus','Add context','quiet',22)+btn('tools',icon('sliders',16)+'Tools','pill')}<div class="spacer"></div>${web?pill('web',icon('globe',16)+'Web',true):ic('web','globe','Search the web','',21)}<div id="sendSlot"></div></div></div>`
 dock()
}
function dock(){
 const a=$('#attached')
 a.innerHTML=(replyQuote?`<div class="row quote"><span class="grow shorten">${text(replyQuote)}</span>${ic('unquote','x','Remove quote','sm',15)}</div>`:'')+files.map((f,i)=>`<div class="asset">${btn('preview:'+i,(f.kind==='image'&&f.url?`<img class="thumb" src="${f.url}">`:`<span class="thumb">${icon(f.kind==='image'?'image':'doc')}</span>`))}${btn('preview:'+i,`<b>${text(f.name)}</b><small>${text(f.state)}</small>${f.state==='Uploading'?'<progress max="100" value="'+f.percent+'"></progress>':''}`,'grow')}${f.state==='Upload failed'?ic('retry:'+i,'refresh','Retry','sm'):''}${ic('remove:'+i,'x','Remove attachment','sm',17)}</div>`).join('')
 sendState()
}
function sendState(){
 const blocked=files.some(f=>f.state!=='Ready')||(!files.length&&!val('ask'))
 $('#sendSlot').innerHTML=btn(busy?'stop':'send',icon(busy?'stop':'up',21),'icon solid',busy?'Stop response':'Send message',!busy&&blocked?'disabled':'')
 $('.emblem')?.classList.toggle('live',busy)
}
function reset(newChat=true){
 if(busy){clearTimeout(timer);busy=false;if(turns.length)turns.at(-1).k='stopped'}
 if(newChat){if(turns.length&&!privateMode)history.unshift({name:turns[0].q,turns:turns.map(x=>({...x})),pin:false});greeting++;chosen=(chosen+5)%artNames.length;suggestionSet++}
 closePanel(true);files.forEach(f=>{if(f.url)URL.revokeObjectURL(f.url)});files=[];replyQuote='';draft='';web=false;turns=[];active='';title='Copilot'
 header();nav();composer();welcome()
}
function settings(){
 sheet('Copilot',toggle('privacy','lock','Private chat',privateMode,'Start without saved history or memory')+toggle('theme','moon','Dark appearance',theme)+line('memory','brain','Memory & preferences')+line('saved','star','Saved prompts')+line('playbook','book','School playbook'))
}

