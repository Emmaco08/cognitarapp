function setDraft(s){draft=s;composer();$('#ask').focus();resizeAsk()}
function resizeAsk(){const a=$('#ask');a.style.height='auto';a.style.height=min(a.scrollHeight,100)+'px';draft=a.value;sendState()}
function findIntent(q){
 if(web)return 'research'
 if(active==='remediate'&&/^(yes|sure|ok|no)\b/i.test(q)&&!/^(yes|sure|ok|no)( please| thanks)?[.! ]*$/i.test(q))return 'clarifyGuide'
 const t=tools.find(t=>q.startsWith(t[2]+' · '));if(t)return t[0]
 if(files.length&&/scan|question|extract/i.test(q))return 'scan'
 for(const [re,k] of [[/^(yes|sure|ok)\b/i,'guide'],[/^no\b/i,'no'],[/register|add student|create student/i,'student'],[/search|sources|web/i,'research'],[/result|score|test|compare/i,'table'],[/entrance/i,'ce'],[/approval|pending/i,'approval'],[/live|online/i,'support'],[/plan|draft|paper|exam|question/i,'draft'],[/today|brief/i,'brief']])if(re.test(q)&&(!['guide','no'].includes(k)||active==='remediate'))return k
 return 'general'
}
function saveQuestion(){qs[selected]=val('qedit')||qs[selected];if(selected)unclear=val('choice')}
function saveStudent(){if($('#person')){learner=val('person');login=val('username');grade=val('grade')}}
function rerender(k){closePanel(true);renderReply(scrollPane.lastElementChild,k)}
function fillStudent(){for(const [id,v] of [['person',learner],['username',login],['grade',grade]])$('#'+id).value=v}
function copy(t){navigator.clipboard?.writeText(t).then(()=>toast('Copied')).catch(()=>selectText(t))||selectText(t)}
function selectText(t){sheet('Select text','<textarea rows="8" class="field" readonly>'+text(t)+'</textarea>');$('.field').select()}
function transcript(i){
 const r=all('.reply')[i]?.cloneNode(true)
 if(!r)return ''
 r.querySelectorAll('.by,.response,.portalFollow,.decision .choices,button,input,svg').forEach(el=>el.remove())
 return Array.from(r.children).map(el=>el.textContent.trim()).filter(Boolean).join('\n')
}
function action(code,el){
 const [a,b]=code.split(':'),i=Number(b),msg=turns[menuIndex]?.q||''
 if(revealed&&a!=='reveal'){handed=true;revealed=false}
 switch(a){
 case 'applyPatch':send('Apply the new wording','patched',true);break
 case 'undo':append('Undo my last change','undo');break
 case 'restored':send('Restore original wording','restored',true);break
 case 'print':sheet('Print preview',report()+act('printNow','Print'),true);break
 case 'printNow':window.print();break
 case 'fixOne':rerender('conflict');break
 case 'showChart':send('Show class averages','chart');break
 case 'pauseWork':rerender('stopped');break
 case 'nav':return navOut(b)
 case 'leave':location.href='https://appdesign.cognitara.net/';break
 case 'close':closePanel();break
 case 'morph':chosen=(chosen+1)%artNames.length;$('.cloud canvas')?.morph(artNames[chosen]);break
 case 'new':reset();break
 case 'refresh':suggestionSet++;$('.ideas').innerHTML=ideas();break
 case 'settings':settings();break
 case 'theme':theme=!theme;paintTheme();settings();if(reduced.matches&&$('.cloud canvas'))welcome();break
 case 'privacy':reset();privateMode=!privateMode;header();welcome();toast(privateMode?'Private chat started':'Memory settings restored');break
 case 'library':library();break
 case 'thread':{const t=history[i];reset();privateMode=false;header();closePanel(true);if(t.turns)t.turns.forEach(u=>append(u.q,u.k));else append(t.name,t.k);break}
 case 'chatMenu':selected=i;sheet('Chat options',line('pin','star',history[i].pin?'Unpin':'Pin to top')+line('rename','edit','Rename')+line('delete','trash','Delete chat'),false,'library');break
 case 'pin':history[selected].pin=!history[selected].pin;library();break
 case 'rename':sheet('Rename chat',input('name','Chat title',history[selected].name)+gap+act('changeName','Save'));break
 case 'changeName':history[selected].name=val('name')||history[selected].name;library();break
 case 'delete':sheet('Delete chat?',note('This removes the conversation. Saved preferences are managed separately.')+gap+pair('library','Cancel','deleted','Delete'));break
 case 'deleted':history.splice(selected,1);library();break
 case 'saved':sheet('Saved prompts',saved.map((t,j)=>line('use:'+j,'star',text(t))).join('')+input('newPrompt','New prompt','','Write a prompt')+gap+act('createPrompt','Save prompt'),true,'library');break
 case 'createPrompt':if(val('newPrompt'))saved.push(val('newPrompt'));action('saved');break
 case 'use':closePanel(true);setDraft(saved[i]);break
 case 'playbook':sheet('School playbook',note('Use school conventions for class reports and paper reviews.')+toggle('play','book','Use school playbook',play)+section('School guidance')+card('Reports','Class summaries','<p>Use percentages and include class size. Leave student names out of shared summaries.</p>')+(admin?line('rule','edit','Suggest a change'):''),true,'library');break
 case 'rule':sheet('Suggest a change',input('rule','New guidance')+gap+act('close','Done'));break
 case 'play':play=!play;action('playbook');break
 case 'memory':memory();break
 case 'recall':allowRecall=!allowRecall;memory();break
 case 'learn':allowLearn=!allowLearn;memory();break
 case 'context':noMemory=!noMemory;memory();break
 case 'preference':pref();break
 case 'addPref':pref(true);break
 case 'why':sheet('Why this suggestion?',note('You asked for a short results table in three separate conversations. Only the formatting preference is saved.')+line('memory','settings','Manage preferences'));break
 case 'savePref':if(!val('pref'))return toast('Enter a preference');preference=val('pref');learned=false;memory();break
 case 'forget':case 'clear':sheet(a==='forget'?'Forget preference?':'Clear recent context?',note('Future replies will no longer use this information. Your original chats stay in Chats.')+gap+pair('memory','Cancel',a==='forget'?'forgot':'cleared',a==='forget'?'Forget':'Clear'));break
 case 'forgot':preference='';memory();break
 case 'cleared':noMemory=true;memory();toast('Recent context cleared');break
 case 'tools':cat='All';query='';palette();break
 case 'cat':cat=b;palette();break
 case 'composeTool':{const q=tool(b)[2]+' · '+val('scope')+' '+val('extra');closePanel(true);setDraft(q);break}
 case 'tool':if(!promptFor[b]&&tool(b))return prepare(catalogue.find(t=>t.id===b));if(b==='scan')return scanStart();if(!tool(b))return toast('Unavailable for this role');if(b==='ce')subject='Common Entrance';send(promptFor[b],b);break
 case 'plus':add();break
 case 'papers':sheet('Choose a paper',line('paperUse','doc','Cell biology','SS 3 · Draft')+line('paperUse','doc','Mathematics','SS 3 · Live'));break
 case 'paperUse':case 'class':closePanel(true);setDraft(a==='class'?promptFor.table:'Review '+el.querySelector('.grow').firstChild.textContent);break
 case 'scan':scanStart();break
 case 'scanPick':draft=promptFor.scan;composer()
 case 'pick':{const p=$('#pick');p.value='';p.accept=b==='file'?'':'image/*';if(b==='camera')p.setAttribute('capture','environment');else p.removeAttribute('capture');closePanel(true);p.click();break}
 case 'example':{closePanel(true);const f=sample();files.push(f);setDraft(promptFor.scan);upload(f);break}
 case 'remove':{const [f]=files.splice(i,1);if(f.url)URL.revokeObjectURL(f.url);closePanel(true);dock();break}
 case 'retry':closePanel(true);upload(files[i]);break
 case 'preview':preview(i);break
 case 'web':web=!web;setDraft(draft);break
 case 'webEdit':web=true;setDraft(turns.at(-1).q);break
 case 'unquote':replyQuote='';dock();break
 case 'send':{let q=val('ask')||(files.length?'Review this file':'');if(q)send(q,findIntent(q));break}
 case 'stop':clearTimeout(timer);busy=false;rerender('stopped');sendState();break
 case 'retryTurn':{const t=$('.sheet')?turns[menuIndex]:turns.at(-1);send(t.q,t.intent||findIntent(t.q));break}
 case 'message':message(i);break
 case 'copyMsg':closePanel(true);copy(msg);break
 case 'copy':copy(transcript(i));break
 case 'speak':if(window.speechSynthesis){speechSynthesis.cancel();speechSynthesis.speak(new SpeechSynthesisUtterance(transcript(i)))}else toast('Read aloud unavailable');break
 case 'select':selectText(msg);break
 case 'reply':case 'answerQuote':replyQuote=a==='reply'?msg:transcript(menuIndex);closePanel(true);setDraft(draft);break
 case 'editTurn':{const t=$('.menu')?msg:turns.at(-1).q;closePanel(true);setDraft(t)};break
 case 'savePrompt':if(!saved.includes(msg))saved.unshift(msg);closePanel();toast('Prompt saved');break
 case 'feedback':feedback(i);break
 case 'good':closePanel();toast('Thanks for your feedback');break
 case 'report':sheet('What went wrong?',line('good','alert','Inaccurate answer')+line('good','key','Privacy concern')+line('good','x-circle','Action failed'));break
 case 'no':case 'skipLearn':append('No','no',true);break
 case 'yes':if(active!=='remediate')return;send('Yes, make the guide.','guide');break
 case 'change':setDraft('Please make a marking guide for ');break
 case 'acceptLearn':preference='Use a short table for results.';learned=true;append('Remember this preference','remembered',true);break
 case 'details':sheet('Edit plan',(admin?note('Common Entrance · Admissions paper'):input('subject','Subject',subject))+input('grade','Class',grade)+input('count','Questions',amount,'','number')+input('time','Minutes',mins,'','number')+gap+act('applyPlan','Update plan'));break
 case 'applyPlan':if((!admin&&!val('subject'))||!val('grade')||+val('time')<=0||+val('count')<1)return toast('Complete all fields');subject=admin?'Common Entrance':val('subject');grade=val('grade');amount=+val('count');mins=+val('time');rerender(admin?'ce':'draft');break
 case 'makeDraft':if(admin&&active!=='ce')return toast('Select Common Entrance first');send('Prepare the draft','made',true);break
 case 'questions':if(admin)return sheet('Common Entrance',note('Admissions draft · Preview of the first two questions')+qs.map((q,j)=>line('ceItem:'+j,'doc',text(q),'Key '+keys[j])).join(''),true)
 sheet('Question review',note('First two questions · '+text(subject))+qs.map((q,j)=>line('inspect:'+j,'doc',text(q),'Key '+keys[j])).join(''),true);break
 case 'policy':saveStudent();sheet('Initial password',note('Use a unique, temporary password. Students change it at first sign-in.')+gap+line('auto','key','Generate automatically','Show once after registration')+line('custom','lock','Set at handover','Keep out of the conversation'));break
 case 'auto':case 'custom':policy=a;rerender(active);if(active==='student')fillStudent();break
 case 'checkStudent':saveStudent();if(!learner||!login||!grade)return toast('Fill in name, username and class');rerender(login==='taken'?'conflict':'confirm');break
 case 'editStudent':rerender('student');fillStudent();break
 case 'register':handed=revealed=false;send('Confirm registration',pendingAccess?'pending':'created',true);break
 case 'handover':if(!handed&&policy==='custom')sheet('Set initial password',input('secret','Temporary password','','8 or more characters','password')+note('Share directly with the student.')+gap+act('setSecret','Set password'));else handover();break
 case 'setSecret':if(val('secret').length<8)return toast('Use at least 8 characters');handed=true;closePanel(true);toast('Password set');break
 case 'reveal':revealed=true;handover();break
 case 'doneSecret':closePanel();break
 case 'queue':sheet('Requests',line('close','clock',text(learner),'Pending approval'));break
 case 'approve':learner='Amara Obi';login='amara.obi';grade='SS 3';sheet('Approve student?',note('Amara Obi · SS 3. Approval creates an account and starts a private handover.')+gap+pair('close','Cancel','register','Approve'));break
 case 'defer':append('Keep pending','no');break
 case 'connections':sheet('Disconnected',line('close','wifi','2 connections lost','Last seen 2 min ago'));break
 case 'reconcile':rerender('created');break
 case 'inspect':inspect(i);break
 case 'key':keys[selected]='ABCD'[i];el.parentElement.querySelectorAll('button').forEach(v=>v.classList.toggle('on',el===v));break
 case 'other':saveQuestion();inspect(1-selected);break
 case 'saveQuestion':saveQuestion();reviewQuestions();break
 case 'ceItem':sheet('Question '+(i+1),note(text(qs[i]))+section('Correct answer')+note(keys[i]+(i?' · Oxygen':' · Chloroplast'))+gap+act('questions','Back to review'));break
 case 'target':sheet('Destination',line('review','doc','Cell biology','SS 3 · Draft'));break
 case 'review':reviewQuestions();break
 case 'import':if(admin)return toast('Choose a Common Entrance draft');if(!unclear)return toast('Check choice D in question 2');send('Add both to Cell biology','imported',true);break
 case 'sources':sheet('Sources',citations());break
 case 'source':{const [org,t,s,url]=webSources[i];sheet('Source '+(i+1),card(org,t,'<p>'+s+'</p><small>Chapter summary · Biology 2e</small>')+'<a class="action openLink" target="_blank" rel="noopener noreferrer" href="'+url+'">Open OpenStax '+icon('external',17)+'</a>',false,'sources');break}
 case 'explain':send('Explain it simply','simple');break
 case 'decline':send('Which scores dropped?','decline');break
 case 'expand':limit=max(limit,20);sheet('Compare results',grid(true)+note('Scores are percentages. Change is measured in percentage points.'),true);break
 case 'sort':order=i;{const box=el.closest('.gridbox');box.outerHTML=grid(box.classList.contains('expand'))}break
 }
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-do]');if(b&&!b.disabled)action(b.dataset.do,b)})
document.addEventListener('input',e=>{
 switch(e.target.id){
 case 'ask':resizeAsk();break
 case 'historySearch':cap=12;$('.drawerList').scrollTop=0;listChats();break
 case 'findTool':matches();break
 }
})
document.addEventListener('scroll',e=>{
 const v=e.target;if(!v.matches?.('.over')||limit>=36||v.scrollHeight-v.scrollTop-v.clientHeight>55)return
 limit+=10
 const t=v.scrollTop,box=v.closest('.gridbox')
 box.innerHTML=new DOMParser().parseFromString(grid(box.classList.contains('expand')),'text/html').querySelector('.gridbox').innerHTML
 box.querySelector('.over').scrollTop=t
},true)
document.addEventListener('keydown',e=>{if(e.key==='Escape')action('close');if(e.target.id==='ask'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(!busy)action('send')}})
document.addEventListener('pointerdown',e=>{if(e.target.closest('.bubble'))gesture=setTimeout(()=>{const b=e.target.closest('.bubble');if(b)action(b.dataset.do)},450)})
for(const ev of ['pointerup','pointercancel','pointermove'])document.addEventListener(ev,()=>clearTimeout(gesture))
$('#pick').onchange=async e=>{
 for(const v of e.target.files){
 if(files.length>=5){toast('Up to five files per message');break}
 const kind=v.type.match(/^image\/(png|jpeg|webp)$/)?'image':v.type==='application/pdf'?'pdf':v.type==='text/plain'?'text':'other'
 const f={name:v.name,kind,size:Math.ceil(v.size/1024)+' KB',url:URL.createObjectURL(v),state:'Unsupported file'}
 files.push(f);dock()
 if(kind==='text')f.content=await v.slice(0,5000).text()
 if(kind!=='other')upload(f)
 }
}
