let cap=12,cat='All',query='',learned=true,play=true,prev='',selected=0,processing=false
const titles=['Compare SS 3 Biology scores','Photosynthesis lesson sources','Student registration','Morning briefing','Biology paper review','Live exam report']
history=Array.from({length:45},(_,i)=>({name:titles[i%6]+(i>5?' · Week '+(floor(i/6)+1):''),pin:i===0,k:['table','research','student','brief',admin?'ce':'draft','support'][i%6]}))
function library(q=''){
 cap=12
 openPanel(`<section class="drawer" role="dialog" aria-modal="true" aria-label="Chats"><div class="spread"><h2>Chats</h2>${ic('new','edit','New chat','quiet')}</div>${gap+search('historySearch','Search chats',q)}<div class="chips">${pill('saved',icon('star',15)+'Saved')+pill('memory',icon('brain',15)+'Memory')+pill('playbook',icon('book',15)+'Playbook')}</div><div class="drawerList"></div>${line('settings','settings',first+(admin?' Bello':' Eze'),admin?'Administrator':'Teacher')}</section>`)
 listChats()
}
function listChats(){
 const q=val('historySearch').toLowerCase(),list=$('.drawerList')
 let group=''
 const items=history.map((t,i)=>({...t,i})).filter(t=>t.name.toLowerCase().includes(q)).sort((a,b)=>b.pin-a.pin)
 list.innerHTML=items.slice(0,cap).map(({i,name,pin},j)=>{
 const label=pin?'Pinned':j<4?'Today':j<10?'This week':'Earlier'
 const top=group!==label?section(group=label):''
 return top+`<div class="line">${btn('thread:'+i,text(name),'grow')+ic('chatMenu:'+i,'more','Chat options','sm',16)}</div>`
 }).join('')||'<div class="empty">No matching chats</div>'
 list.onscroll=()=>{if(cap<items.length&&list.scrollHeight-list.scrollTop-list.clientHeight<85){cap+=12;listChats()}}
}
function palette(){
 sheet('Tools',search('findTool','Find a tool',query)+'<div class="chips">'+['All','Exams','Insights','People','Research'].map(c=>pill('cat:'+c,c,cat===c)).join('')+'</div><div id="matches"></div>',true)
 matches()
}
function matches(){
 query=val('findTool')
 $('#matches').innerHTML=tools.filter(t=>(cat==='All'||cat===t[3])&&t.join(' ').toLowerCase().includes(query.toLowerCase())).map(([k,n,t,c,d],j)=>line('tool:'+k,n,t,d,'',j)).join('')||'<div class="empty">No matching tools</div>'
}
function add(){
 sheet('Add context',gap+'<div class="triple">'+[['camera','Camera','camera'],['image','Photos','image'],['doc','Files','file']].map(([n,t,k],i)=>btn('pick:'+k,icon(n,25)+t,'pale','','style="--d:'+i*55+'ms"')).join('')+'</div>'+section('From school')+line('papers','doc','Exam paper','Use the current version')+line('class','users','Class results','Compare recent tests')+(admin?'':line('scan','scan','Scan questions','Extract and review before adding'))+line('saved','star','Saved prompt'))
}
function memory(){
 sheet('Memory',note(privateMode?'Private chat is on. This chat won’t read or save personal memories.':'Choose what Copilot can use across chats. You can change or forget an item at any time.')+toggle('recall','brain','Use saved preferences',allowRecall)+toggle('learn','activity','Suggest preferences',allowLearn,'Ask me before saving a pattern')+section('Saved preferences')+(preference?line('preference','grid',text(preference),learned?'Learned · Confirmed by you':'Added by you'):'<p>No saved preferences.</p>')+line('addPref','plus','Add a preference')+section('Recent context')+toggle('context','clock','Use recent chats',!noMemory,'Resume work across conversations')+line('clear','trash','Clear recent context','Keep original conversations'),true,'library')
}
function pref(add=false){
 sheet(add?'Add preference':'Edit preference',input('pref','What should Copilot remember?',add?'':preference,'e.g. Keep answers short')+(add?'':line('why','info','Why this preference?'))+gap+(add?act('savePref','Save preference'):pair('forget','Forget','savePref','Save changes')),false,'memory')
}
function scanStart(){
 sheet('Scan questions',note('Choose a clear image or PDF. You’ll review the wording, choices and answer keys before adding anything.')+gap+line('scanPick:camera','camera','Take a photo')+line('scanPick:file','upload','Choose a worksheet')+line('example','doc','Biology worksheet','2 questions · 1 page'),false,'plus')
}
const sample=(state='Ready')=>({name:'Biology worksheet.pdf',state,kind:'pdf',percent:56})
function upload(f){
 f.state='Uploading';f.percent=0;dock()
 const h=setInterval(()=>{if(!files.includes(f))return clearInterval(h)
 f.percent+=10
 if(f.percent>100)f.state='Checking'
 if(f.percent>=130){f.state='Ready';clearInterval(h)}
 let p=all('.asset progress')[files.indexOf(f)]
 if(f.percent>=110)dock();else if(p)p.value=f.percent
 },200)
}
function preview(i){
 const f=files[i];if(!f)return
 let body=!f.url?paper():f.kind==='image'?`<img class="preview" alt="Selected photo" src="${f.url}">`:f.kind==='pdf'?`<object class="preview" data="${f.url}" type="application/pdf" style="width:100%;height:42dvh">PDF preview unavailable on this device.</object>`:f.kind==='text'?'<pre class="note">'+text(f.content)+'</pre>':note('No inline preview for this format. Choose a PDF, image or text file.')
 sheet('Attachment',`<h3>${text(f.name)}</h3><p>${text(f.size||'218 KB')} · ${text(f.state)}</p>`+body+gap+pair('remove:'+i,'Remove',f.state==='Upload failed'?'retry:'+i:'close',f.state==='Upload failed'?'Retry upload':'Done'),true)
}
function inspect(i){
 selected=i
 sheet('Question '+(i+1)+' of 2',paper()+input('qedit','Question',qs[i])+(i?input('choice','Check option D',unclear,'Unreadable text'):'')+section('Correct answer')+'<div class="chips">'+(i?['Oxygen','Nitrogen','Hydrogen',unclear||'Check D']:['Nucleus','Chloroplast','Ribosome','Vacuole']).map((v,j)=>pill('key:'+j,'ABCD'[j]+' · '+text(v),keys[i]==='ABCD'[j])).join('')+'</div>'+gap+pair('other',i?'Previous':'Next','saveQuestion','Save & review'),true)
}
function reviewQuestions(){
 sheet('Review questions',note('Check the source and confirm each answer key.')+qs.map((q,i)=>line('inspect:'+i,i&&!unclear?'alert':'doc',text(q),'Answer '+keys[i]+(i&&!unclear?' · Check D':''))).join('')+line('target','folder','Cell biology','Destination · SS 3')+gap+act('import','Add 2 to draft'),true)
}
function handover(){
 sheet('Sign-in details',line('close','user',text(learner),'@'+text(login)+' · '+text(grade))+(handed?note('This handover has expired. Ask an authorised administrator for a new password.'):revealed?'<div class="positive"><small>Temporary password</small><h2 class="mono">Example-482!</h2></div>'+note('Share privately. The student must change this password at first sign-in.')+gap+act('doneSecret','Done'):note('Reveal once in private. Closing the card hides this password permanently.')+gap+act('reveal','Reveal password')))
}
function message(i){
 menuIndex=i
 openPanel('<section role="dialog" aria-label="Message" class="menu" style="top:19%;right:6%">'+[['copyMsg','copy','Copy text'],['select','keyboard','Select text'],['reply','arrow-left','Reply'],['editTurn','edit','Edit as new'],['savePrompt','star','Save prompt']].map(([k,n,t])=>line(k,n,t,'',' ')).join('')+'</section>')
}
function feedback(i){
 menuIndex=i
 sheet('Response',line('answerQuote','arrow-left','Reply to this answer')+line('retryTurn','refresh','Try again')+line('good','check-circle','Helpful')+line('report','alert','Report a problem'))
}
function navOut(k){
 if(k==='copilot'){if(active)scrollPane.scrollTo({top:scrollPane.scrollHeight,behavior:'smooth'});else action('morph');return}
 if(embedded)return parent.postMessage({copilotNav:k,theme},location.origin)
 sheet('Leave Copilot?',note('Return to the school app to open '+text(k)+'.')+gap+pair('close','Stay','leave','Open app'))
}

