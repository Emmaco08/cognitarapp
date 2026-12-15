const accounts=roles.map(()=>({photo:'',contact:'',changed:false,alerts:true,chat:[],history:[],prompts:[],memory:[],remember:true}))
const acct=()=>accounts[role], playbook=['Use the school grading policy.']
let photoDraft='',updated=false,attached='',chatTimer
function photoFor(n){let a=accounts[profiles.findIndex(v=>v[0]===n)];return a?.photo?`<img class="avatar" src="${a.photo}" alt="">`:''}
function profileCard(){
 const [n,c,u]=profiles[role]
 return `<div class="identity">${btn('go:editMe',avatar(n),'','Edit profile photo')}<h2>${txt(n)}</h2><small>${txt(c)} · @${u}</small>${second('go:editMe','Edit profile','edit','compact')}</div>`+
 cell('go:password','lock','Password',acct().changed?'Updated':'Manage sign-in')+
 cell('go:system','wifi','Connection & updates',updated?'Up to date':'Update available')+
 (!student()?cell('go:copilot','sparkle','Copilot','Chats, saved prompts and memory')+cell('go:workspace','layers','School tools','Papers, people and reports'):'')
}
function studioView(){
 let a=acct(),[n,c,u]=profiles[role]
 if(page==='editMe')return sub('Edit profile',`<div class="identity"><div id="photo">${avatar(n)}</div><input hidden id="pick" type="file" accept="image/*" style="display:none"><div class="row">${link('choosePic','Choose photo','upload')}${link('removePic','Remove')}</div><small>JPG, PNG or WebP · Up to 6 MB</small></div>`+field('Display name','myName',n)+field('Contact email · optional','contact',a.contact,'name@example.com','email')+check('Show school notifications','notices',a.alerts)+cell('','shield',roles[role]+' · '+u,txt(schoolName)+' · '+c)+note('Your school manages your username, role and class.'),primary('saveMe','Save profile','check'))
 if(page==='password')return sub('Password',title('Change password','Choose a different password with at least eight characters.')+field('Current password','old','','','password')+field('New password','fresh','','8 or more characters','password')+field('Confirm password','repeat','','','password')+check('Show passwords','visiblePw'),primary('savePW','Save changes','check'))
 if(page==='system')return sub('Connection & updates',gap+tile('wifi')+title('You’re online',txt(schoolName))+subtitle('App version')+cell(updated?'':'update','download',updated?'Up to date':'Update available',updated?'Version 3.1':'Version 3.1 · What’s new')+note('Finish any active exam before updating.'))
 if(page==='organise'){
 const p=exam()
 return sub('Paper organisation',title(txt(p.name),'Sections and shared passages')+subtitle('Sections',p.live?'':'sectionAdd','Add')+((p.sections||[]).map((name,j)=>cell(p.live?'':'sectionRemove:'+j,'layers',txt(name),p.qs.filter(q=>q.section===name).length+' questions',p.live?'':icon('trash',17))).join('')||note('Create a section to organise your questions.'))+subtitle('Question groups')+p.qs.map((q,j)=>cell(p.live?'previewQ:'+j:'assignSection:'+j,'doc',txt(q.t),txt(q.section||'Unassigned')+(q.p?' · Passage':''))).join('')+subtitle('Shared passages')+([...new Set(p.qs.map(q=>q.p).filter(Boolean))].map(t=>note(txt(t),p.qs.filter(q=>q.p===t).length+' linked questions')).join('')||note('Add a passage in the question editor. Reuse it on another question to link them.')))
 }
 if(page==='workspace')return sub('School tools',cell('go:create','plus','Create a paper')+cell('go:import','upload','Import questions')+cell('go:jamb','layers','JAMB builder')+cell('go:entrance','grad','Common Entrance')+cell('go:live','activity','Monitor attempts')+cell('go:reports','trophy','Grade release')+cell('go:analytics','chart','Performance & usage')+cell(admin()?'nav:people':'nav:classes','users','School directory')+(admin()?cell('go:pendingList','clock','Approvals')+cell('go:importStatus','server','Desktop imports')+cell('go:logs','book','Audit & warnings')+cell('go:billing','key','Licence & backups'):''))
 if(page==='attachView')return attachView()
 if(page==='library')return libraryScreen()
 if(page==='toolbox')return toolsPanel()
 if(page==='favorites')return favoritesScreen()
 if(page==='copilot')return copilot(a)
 if(page==='memory')return sub('Copilot memory',toggle('remember','Personal preferences','Use my preferences and recent tasks for suggestions',a.remember)+(a.remember?cell('clearTopics','undo','Reset suggestions','Forget recent tasks on this device'):'')+subtitle('My preferences','addMemo','Add')+a.memory.map((v,j)=>cell('delMemo:'+j,'',txt(v),'',icon('trash',17))).join('')+subtitle('School playbook',admin()?'addRule':'','Add')+playbook.map((v,j)=>cell(admin()?'delRule:'+j:'','book',txt(v),'',admin()?icon('trash',17):'')).join('')+subtitle('Saved prompts')+(a.prompts.map((v,j)=>cell('delPrompt:'+j,'doc',txt(v),'',icon('trash',17))).join('')||note('Save a message from a chat to reuse it.')))
}
window.addEventListener('offline',()=>disconnected(false))
window.addEventListener('online',connected)
document.addEventListener('change',e=>{
 if(e.target.id==='visiblePw')document.querySelectorAll('#old,#fresh,#repeat').forEach(t=>t.type=e.target.checked?'text':'password')
 if(e.target.id==='pick'){
 const f=e.target.files[0];if(!f)return
 if(!/^image\/(jpeg|webp|png|gif)$/.test(f.type)||f.size>6000000)return toast('Choose a JPEG, WebP, GIF or PNG under 6 MB.')
 photoDraft=URL.createObjectURL(f);$('#photo').innerHTML=`<img class="avatar" src="${photoDraft}" alt="Photo preview">`
 }
})
document.addEventListener('keydown',e=>{if(e.target.id==='ask'&&e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();act('send')}})
function studioAction(k,x,i,el){
 const a=acct()
 if(offline&&k!=='restore'&&k!=='reconnect')return true
 if(k==='go'&&x==='editMe')photoDraft=a.photo
 switch(k){
 case 'sectionAdd':sheet('section','New section',field('Section name','section')+gap+primary('sectionSave','Add section','plus'));break
 case 'sectionSave':{
 const list=exam().sections||(exam().sections=[]),name=val('section')
 if(!name||list.includes(name))return toast('Enter a unique section name.')
 list.push(name);change('Section added');close();repaint();break}
 case 'sectionRemove':{
 const p=exam(),name=p.sections.splice(i,1)[0];p.qs=p.qs.map(v=>v.section===name?{...v,section:''}:v);change('Section removed');repaint();break}
 case 'assignSection':sheet('assign','Question group',select('Section','group',['Unassigned',...(exam().sections||[])],exam().qs[i].section)+gap+primary('assignSave:'+i,'Save','check'));break
 case 'assignSave':exam().qs[i]={...exam().qs[i],section:$('#group').selectedIndex?val('group'):''};change('Question group saved');close();repaint();break
 case 'choosePic':$('#pick').click();break
 case 'removePic':photoDraft='';$('#photo').innerHTML=`<span class="avatar">${initials(profiles[role][0])}</span>`;break
 case 'saveMe':{
 const n=val('myName'),old=profiles[role][0],list=[pupils,teachers,staff][role]
 if(!n||n.length>48||!$('#contact').checkValidity())return toast('Check your name and email.')
 if(n!==old&&[...pupils,...teachers,...staff].includes(n))return toast('Choose a different name.')
 renameStaff(old,n);list[0]=profiles[role][0]=n;if(assignments[old])assignments[n]=assignments[old]
 a.photo=photoDraft;a.contact=val('contact');a.alerts=saveField('notices');change('Profile updated');back();toast('Profile updated');break}
 case 'restore':connected();break

 case 'update':sheet('update','Update available',tile('download')+title('Version 3.1','New profile controls, Copilot shortcuts and clearer connection alerts.')+(running().length?note('Finish the active sitting first.'):primary('install','Install update','download'))+gap+second('close','Later'));break
 case 'install':updated=true;close();repaint();setTimeout(()=>toast('Update complete'),2200);break
 case 'exportReply':{
 const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([a.chat[a.chat.length-1][1]],{type:'text/plain'}));link.download='CogniTara-reply.txt';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);break}
 case 'bookmark':if(!a.prompts.includes(a.chat[i][0]))a.prompts.push(a.chat[i][0]);toast('Prompt saved');break
 case 'remember':a.remember=!a.remember;remember(prefKey('memory'),a.remember?'on':'off');if(!a.remember)clearTopics();repaint();break
 case 'addMemo':case 'addRule':sheet(k,'New preference',field('Instruction','memo','','Use short explanations')+gap+primary('memo','Save','check'));break
 case 'memo':if(!val('memo'))return toast('Enter an instruction.');(popup==='addMemo'?a.memory:playbook).push(val('memo'));close();repaint();break
 case 'delMemo':case 'delRule':case 'delPrompt':({delMemo:a.memory,delRule:playbook,delPrompt:a.prompts})[k].splice(i,1);repaint();break
 default:return false
 }
 return true
}
