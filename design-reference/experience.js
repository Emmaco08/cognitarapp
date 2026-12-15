const keyspace='ct-mobile-5-'
function remember(k,v){try{v==null?localStorage.removeItem(keyspace+k):localStorage.setItem(keyspace+k,String(v))}catch{}}
function recall(k){try{return localStorage.getItem(keyspace+k)}catch{return null}}
function greeting(){const hour=new Date().getHours();return hour<12?'morning':hour<17?'afternoon':'evening'}
function chapterLabel(){return `<span class="num">0${slide+1}</span><span>${chapters[slide][0]}</span>`}
function boot(){
 theme=recall('theme')?recall('theme')==='dark':matchMedia('(prefers-color-scheme: dark)').matches
 document.body.classList.toggle('dark',theme)
 const last=recall('member')
 if(recall('opened'))page=recall('school')===code?'login':'school'
 if(last!==null&&['0','1','2'].includes(last)){role=+last;page='home'}
 restorePreferences();render('boot');launch()
}
function changeTheme(){
 theme=!theme;remember('theme',theme?'dark':'light')
 document.body.classList.toggle('dark',theme)
 const toggle=$('[data-a=theme]')
 if(page==='profile')repaint()
 else if(toggle){toggle.innerHTML=icon(theme?'sun':'moon');motion(toggle,[{transform:'rotate(-120deg)'},{transform:'none'}]);if(reduce.matches&&page==='intro')repaint()}
 document.querySelector('meta[name="theme-color"]').content=theme?'#141414':'#ffffff'
}
function gateArt(login){
 return `<div class="gateArt ${login?'personal':''}" aria-hidden="true"><svg viewBox="0 0 340 164" fill="none" stroke="currentColor" stroke-linecap="round">
 ${Array.from({length:29},(_,i)=>{
 const x=8+4.8*i,y=16+1.6*i,w=170-x
 return login?`<ellipse cx="170" cy="82" rx="${56+i*.6}" ry="${23+i*.92}" transform="rotate(${i*6.3} 170 82)" style="--n:${i}"/>`:
 `<path style="--n:${i}" d="M${x} 149 V${y+w*.46} Q${x} ${y} 170 ${y} T${340-x} ${y+w*.46} V149"/>`
 }).join('')}
 </svg><span>${icon(login?'user':'grad',27)}</span></div>`
}
function designView(){
 if(!['school','login'].includes(page))return
 const login=page==='login',head=`<div class="top">${login?btn('changeSchool',icon('chevron-left',18)+'Change school','link'):btn('sheet:id',icon('help',18)+'Help','link')}${circ('theme',theme?'sun':'moon','Change appearance')}</div>`
 const art=gateArt(login)
 const schoolPage=`<div class="gateTitle"><h1>Find your <i>school.</i></h1><p>Enter the School ID from your administrator to connect to your school.</p></div>
 <label for="code">School ID</label><div class="field">${icon('grad')}<input id="code" spellcheck="false" autocomplete="off" autocapitalize="characters" maxlength="22" placeholder="Enter school ID"></div>
 ${primary('lookup','Continue')}${link('sheet:id','Where do I find my ID?')}`
 const memberPage=signInPanel()
 return frame(head,art+(login?memberPage:schoolPage),'','gate '+(login?'welcomeBack':'lookup'))
}
async function digest(value){
 const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))
 return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('')
}
function arrive(){
 const avatar=$('.dash .avatar')
 motion(avatar,[{opacity:0,transform:'scale(.25)'},{opacity:1,transform:'scale(1.13)',offset:.7},{transform:'scale(1)'}],580,310)
 motion($('.hero'),[{opacity:0,transform:'perspective(850px) rotateX(24deg) translateY(70px)'},{opacity:1,transform:'none'}],800,120)
}
async function replacePassword(){
 const old=await digest(val('old')),fresh=val('fresh')
 if(old!==gates[role]||fresh.length<8||fresh===val('old'))return toast('Check your current password and choose a new one.')
 if(fresh!==val('repeat'))return toast('The passwords don’t match.')
 gates[role]=await digest(fresh);acct().changed=true;back();toast('Password updated')
}
function designAction(k,x,i,el){
 switch(k){
 case 'changeSchool':remember('school',null);go('school','','root');break
 case 'lookup':
 if(val('code').toUpperCase().replace(/[ -]/g,'')!=='CT4829A')return sheet('invalid','School not found',note('Check the ID with your school administrator and try again.')+primary('close','Try again','refresh'))||true
 busy('Finding school…',()=>{remember('school',code);go('login','','root')});break
 case 'signin':signIn();break
 case 'loginHelp':sheet('signInHelp','Trouble signing in?',note('Check your username with '+txt(schoolName)+'. Passwords are case-sensitive. If you need a reset, contact your school administrator.')+gap+primary('close','Try again','')+gap+second('changeSchool','Change school','grad'));break
 case 'savePW':replacePassword();break
 case 'logout':sheet('logout','Sign out?',note('You can sign back in to '+txt(schoolName)+' with your school account.')+primary('leaveAccount','Sign out','logout')+gap+second('close','Cancel'));break
 case 'leaveAccount':
 remember('member',null);role=0;readNotice=false;attached='';featured=null;go('login','','root');break
 default:return false
 }
 return true
}
function afterPage(style){
 app.dataset.page=page;showTourEntry(style);studentMotion(style);facultyMotion(style);aiAfter()
 if(page==='copilot'&&acct().chat.length)$('.scroll').scrollTop=999999
 if(style==='still')return
 if(page==='school'||page==='login'){
  document.querySelectorAll('.gate .scroll > *').forEach((el,j)=>motion(el,[{transform:'translateY(24px)',opacity:0},{transform:'none',opacity:1}],610,j*44+(style==='boot'?1210:175)))
 }
 if(style==='boot'&&page==='home'){
  motion($('.dash .scroll'),[{opacity:0,transform:'translateY(42px)'},{opacity:1,transform:'none'}],710,1460)
  motion($('.dash .avatar'),[{transform:'scale(.2)'},{transform:'scale(1.12)',offset:.75},{transform:'none'}],490,1380)
 }
 if(page==='results')animateScores()
 if(page==='compose')document.querySelectorAll('.answerEntry textarea').forEach(el=>{el.style.height=Math.min(180,el.scrollHeight+2)+'px'})
 if(page==='copilot')motion($('.aiWelcome'),[{opacity:0,transform:'translateY(36px) scale(.93)'},{opacity:1,transform:'none'}],660)
 if(page==='sit')$('.chips .on')?.scrollIntoView({block:'nearest',inline:'nearest'})
 const group=document.querySelectorAll('.scroll > .cell, .scroll > .toggle,.scroll > .panel,.scroll > .note,.scroll > .shortcuts, .scroll > .answerEntry')
 Array.from(group).slice(0,10).forEach((el,j)=>motion(el,[{opacity:0,transform:'translateY(12px)'},{opacity:1,transform:'none'}],405,j*32))
}
function decorateSheet(k){
 const panel=$('.sheet')
 const kind={stop:'stop',deleteQ:'trash',delete:'trash',denied:'lock',logout:'logout',release:'trophy',sync:'refresh',invalid:'search',id:'grad',backup:'server',approve:'user',update:'download',session:'activity',access:'pause'}
 if(kind[k])panel.insertAdjacentHTML('afterbegin',`<div class="medallion">${icon(kind[k],27)}</div>`)
 Array.from(panel.children).slice(0,12).forEach((el,j)=>motion(el,[{transform:'translateY(18px)',opacity:0},{transform:'none',opacity:1}],450,75+j*36))
}
function pauseDialog(i){
 const who=['Everyone except admins','Students','Teachers'][i]
 sheet('access','Pause access?',`<p class="reason">${who} will be unable to sign in until you restore access. Administrators can still sign in.</p>
 <div class="impact">${['Students','Teachers','Admins'].map((name,j)=>`<div class="spread"><span class="row">${icon(['grad','teacher','shield'][j],19)}${name}</span><b>${(j<2&&(!i||j===i-1||!access[j+1]||!access[0]))?'Paused':'Active'}</b></div>`).join('')}</div>
 <div class="decision">${second('close','Cancel')}${primary('pauseAccess:'+i,'Pause access','pause')}</div>`)
}

// Carry the departing artwork into the next screen in glass-local coordinates.
function artworkExit(from,to){
 if(reduce.matches||!['intro','school','login'].includes(from)||!['school','login','home'].includes(to))return
 const source=$('.universe canvas,.gateArt')
 if(!source)return
 const shell=$('#glass'),frame=shell.getBoundingClientRect(),scale=frame.width/shell.offsetWidth
 function position(node){
 const r=node.getBoundingClientRect()
 return {x:(r.left-frame.left+r.width/2)/scale-shell.clientLeft,y:(r.top-frame.top+r.height/2)/scale-shell.clientTop,w:r.width/scale,h:r.height/scale}
 }
 const start=position(source),container=document.createElement('div')
 container.className='glassBridge'
 let visual
 if(source.tagName==='CANVAS'){
 const region=position($('.universe'))
 visual=document.createElement('canvas')
 visual.width=source.width;visual.height=source.height
 visual.getContext('2d').drawImage(source,0,0)
 visual.style.transformOrigin='50% '+(region.y-start.y+start.h/2)+'px'
 start.cy=region.y
 }else visual=source.cloneNode(true)
 Object.assign(visual.style,{position:'absolute',margin:'0',top:start.y-start.h/2+'px',left:start.x-start.w/2+'px',width:start.w+'px',height:start.h+'px'})
 container.append(visual)
 return ()=>{
 const anchor=$('.gateArt span,.dash .avatar')
 if(!anchor)return
 shell.append(container)
 const finish=position(anchor)
 const destination='translate('+(finish.x-start.x)+'px,'+(finish.y-(start.cy||start.y))+'px) rotate(-28deg) scale(.14)'
 const a=visual.animate([{opacity:1,transform:'none'},{opacity:.62,offset:.53},{opacity:0,transform:destination}],{duration:730,easing:'cubic-bezier(.36,.02,.15,1)',fill:'both'})
 a.onfinish=()=>container.remove()
 }
}
