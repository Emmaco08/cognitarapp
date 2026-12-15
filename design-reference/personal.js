
// Sign-in states
function signInPanel(){
 return `<div class="gateTitle"><h1>Welcome <i>back.</i></h1><p>${txt(schoolName)}</p></div>
 <label for="username">Username</label>
 <div class="field loginField">${icon('user',19)}<input id="username" aria-describedby="loginProblem" placeholder="Enter your username" autocapitalize="none" autocomplete="username" enterkeyhint="next" spellcheck="false"></div>
 <div class="loginLabels"><label for="pwd">Password</label>${link('loginHelp','Forgot password?')}</div>
 <div class="field loginField">${icon('lock',19)}<input id="pwd" type="password" autocomplete="current-password" enterkeyhint="go" aria-describedby="loginProblem caps" placeholder="Enter your password">${btn('reveal',icon('eye',20),'link','Show password')}</div>
 <div id="caps" hidden>Caps Lock is on</div>
 <div id="loginProblem" role="alert" aria-atomic="true"></div>
 ${primary('signin','Sign in')}${link('go:register','Register as a student','arrow-up-right')}`
}
function clearSignInFeedback(){
 const box=$('#loginProblem');if(!box)return
 box.replaceChildren()
 document.querySelectorAll('.loginField input').forEach(t=>t.removeAttribute('aria-invalid'))
 $('.welcomeBack').classList.remove('denied')
 $('.gateArt span').innerHTML=icon('user',27)
 $('[data-a=signin]').innerHTML='Sign in'+icon('arrow',20)
}
function signInProblem(empty){
 const bad=empty||'pwd',target=$('#'+bad),button=$('[data-a=signin]')
 $('.welcomeBack').classList.add('denied')
 $('.gateArt span').innerHTML=icon('lock',24)
 target.setAttribute('aria-invalid','true')
 if(!empty){
  $('#pwd').value='';$('#pwd').type='password'
  const reveal=$('[data-a=reveal]');reveal.innerHTML=icon('eye',20);reveal.title='Show password';reveal.setAttribute('aria-label','Show password')
  $('#username').setAttribute('aria-invalid','true')
 }
 button.innerHTML='Try again'+icon('arrow',20)
 const box=$('#loginProblem')
 box.innerHTML=icon('alert',19)+'<div><b>'+(empty?'Enter your '+(bad==='pwd'?'password':'username'):'We couldn’t sign you in')+'</b>'+(empty?'':'<span>Check your username and password. Passwords are case-sensitive.</span>')+'</div>'
 target.focus({preventScroll:true})
 motion(target.closest('.field'),[0,-4,4,-2,2,0].map(x=>({transform:'translateX('+x+'px)'})),340)
 motion(box,[{opacity:0,transform:'translateY(-6px)'},{opacity:1,transform:'none'}],310)
 requestAnimationFrame(()=>{if(box.isConnected)box.scrollIntoView({block:'nearest',behavior:reduce.matches?'instant':'smooth'})})
}
let verifying=false
async function signIn(){
 if(verifying||page!=='login')return
 if(!val('username'))return signInProblem('username')
 if(!$('#pwd').value)return signInProblem('pwd')
 const field=$('#pwd'),pw=field.value,name=val('username').toLowerCase()
 const found=profiles.findIndex(v=>v[2]===name)
 verifying=true
 try{
  const proof=await digest(pw)
  if(!field.isConnected||pw!==field.value||name!==val('username').toLowerCase())return
  if(found<0||proof!==gates[found])return signInProblem()
  role=found;restorePreferences()
  if(!admin()&&(!access[0]||!access[2-role]))return accessIssue()
  busy('Signing in…',()=>{remember('member',role);go('home','','root');arrive()})
 }finally{verifying=false}
}
document.addEventListener('input',e=>{
 if(page==='login'&&e.target.matches('#username,#pwd')&&$('.welcomeBack.denied'))clearSignInFeedback()
})
for(const ev of ['keydown','keyup','focusout'])document.addEventListener(ev,e=>{
 if(e.target.id==='pwd'&&$('#caps'))$('#caps').hidden=!e.getModifierState?.('CapsLock')
})

// Personalisation stores a rolling list of topic IDs only.
const prefKey=(kind,n=role)=>[kind,code,n,profiles[n][2]].join('-')
function restorePreferences(){
 if(student())return
 acct().remember=recall(prefKey('memory'))!=='off'
}
const topics={
 blueprint:['Plan an exam','file-plus','generate readiness forms','plan design test exam assessment create'],
 generate:['Draft questions','edit','readiness blueprint doctor','quiz set questions draft biology chemistry algebra maths'],
 readiness:['Check a paper','check-circle','doctor forms generate','check key verify ready audit quality'],
 forms:['Create Form B','copy','readiness generate','parallel alternate variant copy version'],
 remediate:['Class review','book','at-risk compare brief-parent','remedial remediation review lesson practice teach'],
 'brief-parent':['Parent update','mail','remarks at-risk','parent home letter message family'],
 remarks:['Write remarks','edit','brief-parent compare','comment reports remarks feedback'],
 brief:['Daily briefing','activity','invigilate compare','daily today briefing morning'],
 invigilate:['Live support','activity','forensics brief','live pause resume timer sitting support monitoring invigilate'],
 forensics:['Exam warnings','shield','invigilate','integrity warnings events focus'],
 'at-risk':['Find learning gaps','target','remediate compare remarks','struggling weak risk improve failing pupils'],
 compare:['Compare scores','chart','at-risk remediate broadsheet','result results scores grades comparison analytics performance marks'],
 doctor:['Review options','search','readiness','options answers distractors questions'],
 'audit-school':['School overview','shield','approvals principal','school overview dashboard status access'],
 principal:['Board report','chart','usage-insights coverage','board summary report leadership'],
 approvals:['Student approvals','users','students classes','approval approve pending admission registration enroll enrol'],
 students:['Student records','users','approvals promote','pupil students roster add'],
 teachers:['Teacher list','teacher','handover classes','teachers teaching staff'],
 handover:['Hand over exams','arrow-right','teachers coverage','handover reassign transfer'],
 classes:['Class structure','layers','students subjects','classes classroom'],
 subjects:['Subjects','book','classes coverage','curriculum subjects'],
 coverage:['Exam coverage','doc','principal teachers','papers coverage exams scheduled'],
 'usage-insights':['Usage insights','trend','principal logs','usage activity adoption'],
 logs:['Activity log','clock','usage-insights','logs activity audit'],
 ce:['Entrance exams','grad','cutoff ce-staff ce-questions','entrance admissions applicants common'],
 cutoff:['Try a cutoff','target','ce ce-staff','cutoff threshold seats merit eligible'],
 'ce-staff':['Entrance access','key','ce cutoff','delegation permissions entrance'],
 'ce-questions':['Entrance items','edit','ce cutoff','entrance questions'],
 'new-term':['New term','calendar','promote classes','term rollover new session'],
 promote:['Progression','trend','classes students','promote promotion graduate progression'],
 admins:['Administrators','shield','settings teachers','administrator admins principal'],
 broadsheet:['Broadsheet','doc','compare principal','broadsheet grades results'],
 settings:['School policies','settings','classes subjects','settings policies grading']
}
function taskTopic(turn,n){
 const words=new Set(turn[0].toLowerCase().match(/[a-z]+/g)||[])
 let best='',weight=0
 for(const [key,row] of Object.entries(topics)){
  if(!commands.some(c=>c[0]===key&&c[5].includes(roles[n].toLowerCase())))continue
  const score=row[3].split(' ').filter(w=>words.has(w)).length+(key===turn[3]?1.5:0)
  if(score>weight){weight=score;best=key}
 }
 return best
}
function recentTopics(n=role){
 const a=accounts[n];if(!a.remember)return []
 if(!a.topicLog){
  try{const saved=JSON.parse(recall(prefKey('recent',n)));if(Array.isArray(saved))a.topicLog=saved.filter(k=>Object.hasOwn(topics,k)).slice(0,18).map(key=>({key}))}catch{}
 }
 return a.topicLog||=[]
}
function storeTopics(n){
 remember(prefKey('recent',n),JSON.stringify(recentTopics(n).map(v=>v.key)))
}
function learnTopic(a,turn){
 if(!a.remember)return
 const n=accounts.indexOf(a),key=taskTopic(turn,n)
 if(!key)return
 const log=recentTopics(n)
 log.unshift({key,turn});log.splice(18);storeTopics(n)
}
function forgetTopics(chat){
 acct().topicLog=recentTopics().filter(v=>!chat.includes(v.turn));storeTopics(role)
}
function clearTopics(){acct().topicLog=[];remember(prefKey('recent'),null)}
function suggestTasks(){
 const allowed=new Set(toolsForRole().map(t=>t[0]))
 const weights=new Map()
 const add=(key,value)=>{if(allowed.has(key)&&topics[key])weights.set(key,(weights.get(key)||0)+value)}
 const defaults=teacher()?['blueprint','readiness','brief','remediate','generate','compare','invigilate','at-risk']:['audit-school','approvals','principal','ce','invigilate','usage-insights','teachers','coverage']
 defaults.forEach((k,i)=>add(k,.3-.03*i))
 recentTopics().forEach(({key},i)=>{
  const w=.73**i
  add(key,w*1.5)
  topics[key][2].split(' ').forEach((k,j)=>add(k,w*(1.19-j*.23)))
 })
 return [...weights.keys()].sort((a,b)=>weights.get(b)-weights.get(a))
}
function welcomeTime(h=new Date().getHours()){
 return h<5?'Still up':h<7?'Early bird':h<12?'Good morning':h<17?'Good afternoon':'Good evening'
}
function greetingText(){
 const name=profiles[role][0].trim().split(/\s+/)[0]
 return welcomeTime()==='Still up'?'Still up, '+name+'?':welcomeTime()+', '+name
}
function welcomePrompts(){
 const key=recentTopics()[0]?.key
 const line=key&&['generate','forms','blueprint','readiness','doctor'].includes(key)?'Another <i>paper?</i>':key&&['ce','cutoff','ce-questions','ce-staff'].includes(key)?'Review <i>admissions?</i>':key&&['compare','at-risk','remediate','broadsheet'].includes(key)?'Check <i>progress?</i>':''
 return [line||'How can I <i>help?</i>',teacher()?'What’s on <i>today?</i>':'Where to <i>start?</i>',line?'How can I <i>help?</i>':'What’s <i>next?</i>']
}
function recommendedButtons(start=0){
 const choices=suggestTasks()
 return Array.from({length:4},(_,i)=>{
 const key=choices[(start+i)%choices.length],[title,ic]=topics[key]
 const cmd=key==='blueprint'?'planWizard':teacher()&&['readiness','generate','forms'].includes(key)?'skill:'+key:'quick:'+key
 return btn(cmd,icon(ic,18)+'<span>'+title+'</span>','starter')
 }).join('')
}
function welcomeAI(){
 return `<section class="aiWelcome todayAI">${sparkCanvas()}<div class="hello"><small>${txt(greetingText())}</small><h1>${welcomePrompts()[0]}</h1></div>
 <div class="smartTasks"><div class="pickHead"><span>${recentTopics().length?'Based on recent requests':'Suggested for you'}</span>${circ('moreIdeas','refresh','Show more suggestions','tiny')}</div>
 <div class="starters">${recommendedButtons()}</div></div></section>`
}
let promptClock
function startWelcome(){
 clearInterval(promptClock)
 const el=$('.todayAI');if(!el||tour)return
 const lines=welcomePrompts(),title=el.querySelector('h1'),label=el.querySelector('small')
 let i=0
 promptClock=setInterval(()=>{
 if(!el.isConnected)return clearInterval(promptClock)
 if(document.hidden||popup||$('#ask')?.value||document.activeElement===$('#ask'))return
 label.textContent=greetingText()
 if(reduce.matches)return
 title.innerHTML=lines[++i%lines.length]
 motion(title,[{opacity:0,transform:'translateY(10px)',filter:'blur(4px)'},{opacity:1,transform:'none',filter:'none'}],620)
 },6900)
}
function personalAction(k){
 if(k==='moreIdeas'){
 const panel=$('.todayAI'),list=panel.querySelector('.starters')
 const start=(Number(panel.dataset.offset||0)+4)%suggestTasks().length
 panel.dataset.offset=start;list.innerHTML=recommendedButtons(start)
 motion(panel.querySelector('.pickHead svg'),[{transform:'rotate(-200deg)'},{transform:'none'}],500)
 return true
 }
 if(k==='clearTopics'){clearTopics();toast('Recent suggestions cleared');return true}
 return false
}

