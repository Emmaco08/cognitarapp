let directoryTab=0,peopleClass='All',peopleTrack='All',peopleQuery='',personRef=null,newPhoto='',pendingPicks=new Set()
const staffInfo=new Map(teachers.map((n,j)=>[n,{user:j===0?profiles[1][2]:n.toLowerCase().replace(' ','.'),form:j===0?'SS 3':'',courses:[{cls:classes[j],track:'General'}]}]))
const personList=()=>[pupils,teachers,staff][directoryTab]
const personData=(n,t=directoryTab)=>(t===0?pupilInfo:staffInfo).get(n)||{courses:[],form:'',user:profiles.find(v=>v[0]===n)?.[2]||n.toLowerCase().replace(' ','.')}
function renameStaff(old,n){
 if(n===old)return
 for(const records of [pupilInfo,staffInfo])if(records.has(old)){records.set(n,records.get(old));records.delete(old)}
 if(assignments[old]){assignments[n]=assignments[old];delete assignments[old]}
 papers.forEach(p=>{if(p.owner===old)p.owner=n;p.team?.forEach(v=>{if(v.name===old)v.name=n})})
 grants.forEach(g=>{if(g.name===old)g.name=n})
 extraResults.forEach(r=>{if(r.student===old)r.student=n})
}
function peopleScreen(){
 const list=personList(),roleName=['student','teacher','administrator'][directoryTab]
 return root('People',tabs('peopleMode',['Students','Teachers','Admins'],directoryTab)+gap+
 (directoryTab===0?btn('go:pendingList',icon('users',22)+'<span class="grow">Pending approvals</span>'+countPill(pending.length)+icon('chevron-right',16),'adStrip'):'')+
 adSearch('peopleFind','Search '+roleName+'s',peopleQuery)+`<div class="adHead"><strong>${quantity(list.length,roleName)}</strong>${directoryTab===2?'':link('peopleFilters',peopleClass==='All'&&peopleTrack==='All'?'Filter':'Filtered','filter')}</div><div id="directoryRows">${peopleRows()}</div>`+
 (!directoryTab?gap+second('go:progression','Student progression','trend'):''),circ('newPerson','plus','Add '+roleName,'solid'),txt(schoolName))
}
function peopleRows(){
 return personList().map((n,j)=>{
 const d=personData(n),cl=assignments[n]||'SS 3',s=directoryTab===0?cl+' · '+trackOf(n):directoryTab===1?(d.form?'Form teacher · '+d.form:(d.courses?.map(c=>c.cls).join(', ')||'Unassigned')):'@'+d.user
 if(![n,s,d.user,d.courses?.map(c=>c.cls)].join(' ').toLowerCase().includes(peopleQuery.toLowerCase()))return ''
 if(peopleClass!=='All'&&(directoryTab===0?cl!==peopleClass:!d.courses?.some(c=>c.cls===peopleClass)&&d.form!==peopleClass))return ''
 if(peopleTrack!=='All'&&(directoryTab===0?trackOf(n)!==peopleTrack:!!d.form!==(peopleTrack==='Form teachers')))return ''
 return btn('personOpen:'+j,(d.photo?'<img class="avatar" src="'+d.photo+'" alt="">':avatar(n))+`<span class="grow"><b>${txt(n)}</b><small>${txt(s)}</small></span>${icon('chevron-right',17)}`,'adPerson')
 }).join('')||blankState('users','No matches','Try a different name or clear your filters.')
}
const courseLine=(c={})=>`<div class="courseLine">${[classes,tracks].map((arr,i)=>'<select aria-label="'+(i?'Track':'Class')+'">'+arr.map(t=>'<option '+(t===(i?c.track:c.cls)?'selected':'')+'>'+txt(t)+'</option>').join('')+'</select>').join('')}${circ('dropCourse','minus','Remove assignment','tiny')}</div>`
function personEditor(){
 const edit=personRef!=null,n=personRef||'',t=directoryTab,d=personData(n),label=['student','teacher','admin'][t]
 return sub((edit?'Edit ':'Add ')+label,`<div class="personPic">${btn('photoPerson',newPhoto?'<img src="'+newPhoto+'" class="avatar" alt="">':n?avatar(n):icon('upload',24),'','Choose photo')}<input hidden id="photoPersonFile" type="file" accept="image/png,image/jpeg,image/webp"><small>Choose photo</small></div>`+
 field('Full name','memberName',n,'Name')+field(t?'Username':'Admission number / username','memberLogin',d.user,'Username','text','autocapitalize="none"')+
 field(edit?'New password · Optional':'Temporary password','memberPw','','At least 6 characters','password')+(t===2?field('Confirm password','repeatMember','','Repeat password','password'):'')+
 (!t?adminPair(select('Class','memberClass',classes,assignments[n]),select('Track','memberTrack',tracks,n?trackOf(n):'General'))+field('Contact email · Optional','memberEmail',d.email,'','email')+(n!==pupils[0]?select('Status','memberStatus',['Approved','Pending']):''):'')+
 (t===1?subtitle('Teaching assignments','addCourse','Add class')+'<div id="courseList">'+(d.courses?.length?d.courses:[{}]).map(courseLine).join('')+'</div>'+select('Form teacher','formClass',['None',...classes],d.form):''),primary('storeMember',edit?'Save changes':'Add '+label,edit?'check':'plus'))
}
function profilePanel(){
 const n=personRef,t=directoryTab,d=personData(n),own=n===profiles[t][0],scores=allScripts().filter(r=>studentNameFor(r)===n),owned=papers.filter(p=>p.owner===n)
 return sub(['Student','Teacher','Administrator'][t],`<div class="personPic">${d.photo?'<img class="avatar" src="'+d.photo+'" alt="">':avatar(n)}<h2>${txt(n)}</h2><small>@${txt(d.user)}</small></div>`+
 (!t?adminStats([txt(assignments[n]||'SS 3'),'Class'],[scores.length,'Scripts'],[scores.length?meanOf(scores)+'%':'–','Average'])+subtitle(txt(trackOf(n))+' track')+hintLine(txt(d.email||'No email on file'))+subtitle('Results')+(scores.map(recordRow).join('')||note('No completed exams.'))+gap+second('moveMember','Progression','trend'):'')+
 (t===1?subtitle('Assignments')+adminLinks([['','grad','Form teacher',txt(d.form||'Unassigned')],...(d.courses||[]).map(c=>['','book',txt(c.cls),txt(c.track)])])+subtitle('Papers','handover','Handover')+(owned.map(p=>adminPaperRow(p)).join('')||note('No owned papers.')):'')+
 (!own?gap+second('memberRemove','Remove account','trash'):''),
 primary(t===2&&own?'go:editMe':'editMember','Edit profile','edit'))
}
function pendingScreen(){
 return sub('Approvals',title('New students',quantity(pending.length,'registration')+' awaiting review')+(pending.length?subtitle('Requests','pendingAll','Select all')+pending.map((n,j)=>`<div class="adCase">${check('','pend'+j,pendingPicks.has(n))}${cell('pendingInfo:'+j,avatar(n),txt(n),txt(assignments[n]||'SS 3')+' · '+txt(trackOf(n)))}</div>`).join(''):blankState('check-circle','Queue cleared','New requests will appear here.')),pending.length?second('pendingAction:reject','Reject')+primary('pendingAction:approve','Approve','check'):'')
}
function directoryView(){
 switch(page){
 case 'people':return peopleScreen()
 case 'memberForm':return personEditor()
 case 'member':return profilePanel()
 case 'pendingList':return pendingScreen()
 case 'progression':return promoteScreen().replace('<div class="title',select('Current class','originClass',classes,classroom)+'<div class="title')
 }
}
function saveMember(){
 const t=directoryTab,n=val('memberName'),user=val('memberLogin').toLowerCase(),pw=val('memberPw'),old=personRef
 if(!n||!user||/[<>]/.test(user)||(!old||pw)&&pw.length<6||t===2&&pw!==val('repeatMember')||!t&&!$('#memberEmail').checkValidity())return toast('Check the name, username, email and password.')
 if([pupils,teachers,staff,pending].some((list,j)=>list.some(v=>v!==old&&(v.toLowerCase()===n.toLowerCase()||personData(v,j===3?0:j).user===user))))return toast('That name or username is already in use.')
 const courses=[...document.querySelectorAll('.courseLine')].map(row=>({cls:row.children[0].value,track:row.children[1].value}))
 if(t===1&&(!courses.length||new Set(courses.map(v=>v.cls+'|'+v.track)).size!==courses.length))return toast('Choose distinct class and track assignments.')
 const d={user,track:val('memberTrack'),email:val('memberEmail'),form:val('formClass')==='None'?'':val('formClass'),photo:newPhoto,courses}
 const list=personList(),idx=list.indexOf(old)
 if(old){renameStaff(old,n);list[idx]=n;if(!idx){accounts[t].photo=newPhoto;profiles[t][0]=n;profiles[t][2]=user;if(pw)digest(pw).then(v=>gates[t]=v)}}
 else list.push(n)
 if(!t){if(old===pupils[0])profiles[0][1]=val('memberClass')+' · '+d.track;assignments[n]=val('memberClass');pupilInfo.set(n,d);if(val('memberStatus')==='Pending'){list.splice(list.indexOf(n),1);pending.push(n)}}
 else staffInfo.set(n,d)
 personRef=n;peopleQuery='';peopleClass=peopleTrack='All'
 if(!t&&val('memberStatus')==='Pending'){doneAdmin('Sent for approval','people');return}
 doneAdmin(old?'Account updated':'Account added','back')
}
function directoryAction(k,x,i,el){
 switch(k){
 case 'nav':if(x==='people')peopleQuery='';return false
 case 'go':if(x==='progression')oneStudent='';if(x==='pendingList')pendingPicks.clear();return false
 case 'staffList':case 'teachers':directoryTab=1;peopleClass=peopleTrack='All';peopleQuery='';go('people','','root');break
 case 'peopleMode':directoryTab=i;peopleClass=peopleTrack='All';peopleQuery='';render('tab');break
 case 'peopleFilters':sheet('peopleFilters','Filter directory',select('Class','filterByClass',['All',...classes],peopleClass)+select(directoryTab?'Role':'Track','filterByTrack',['All',...(directoryTab?['Form teachers','Subject teachers']:tracks)],peopleTrack)+gap+primary('filterPeople','Show people','filter')+gap+second('resetPeople','Clear filters'));break
 case 'filterPeople':case 'resetPeople':peopleClass=k==='resetPeople'?'All':val('filterByClass');peopleTrack=k==='resetPeople'?'All':val('filterByTrack');close();repaint();break
 case 'newPerson':personRef=null;newPhoto='';go('memberForm');break
 case 'personOpen':personRef=personList()[i];go('member');break
 case 'editMember':newPhoto=personData(personRef).photo||'';go('memberForm');break
 case 'photoPerson':$('#photoPersonFile').click();break
 case 'storeMember':saveMember();break
 case 'addCourse':$('#courseList').insertAdjacentHTML('beforeend',courseLine());break
 case 'dropCourse':el.closest('.courseLine').remove();break
 case 'memberRemove':
 if(directoryTab===1&&papers.some(p=>p.owner===personRef)){toast('Hand over owned papers first.');break}
 confirmAdmin('Remove account?',txt(personRef)+' will lose access to the school.','memberDrop','Remove','trash');break
 case 'memberDrop':{
 const idx=personList().indexOf(personRef)
 if(idx<=0){toast('The primary account must stay active.');break}
 personList().splice(idx,1);pupilInfo.delete(personRef);staffInfo.delete(personRef);delete assignments[personRef]
 papers.forEach(p=>p.team=p.team.filter(v=>v.name!==personRef));grants=grants.filter(v=>v.name!==personRef)
 doneAdmin('Account removed','back');break}
 case 'handover':sheet('handover','Handover',hintLine('Reassign papers owned by '+txt(personRef)+'.')+select('Replacement teacher','replacement',teachers.filter(t=>t!==personRef))+select('Handover mode','giveMode',['Transfer ownership','Keep previous owner as co-teacher','Share as co-teacher'])+gap+primary('giveAll','Apply handover','arrow'));break
 case 'giveAll':{
 const name=val('replacement'),mode=$('#giveMode').selectedIndex
 if(!name){toast('Add a replacement teacher first.');break}
 papers.filter(p=>p.owner===personRef).forEach(p=>{if(mode!==2)assignOwner(p,name,mode===1);else if(!p.team.some(v=>v.name===name))p.team.push({name,level:'Co-teacher'})});doneAdmin('Handover saved');break}
 case 'pendingInfo':sheet('personInfo',txt(pending[i]),note(txt(personData(pending[i],0).user)+' · '+txt(trackOf(pending[i])))+primary('oneApprove:'+i,'Approve','check')+gap+second('oneReject:'+i,'Reject'));break
 case 'pendingAll':pendingPicks=new Set(pending);repaint();break
 case 'oneApprove':case 'oneReject':pendingPicks=new Set([pending[i]]);x=k==='oneApprove'?'approve':'reject'
 case 'pendingAction':if(!pendingPicks.size){toast('Select a registration.');break}
 confirmAdmin(x==='approve'?'Approve students?':'Reject registrations?',txt([...pendingPicks].join(', ')),'reviewPending:'+x,x==='approve'?'Approve':'Reject');break
 case 'reviewPending':pendingPicks.forEach(n=>{if(!pending.includes(n))return;if(x==='approve')pupils.push(n);else pupilInfo.delete(n);pending.splice(pending.indexOf(n),1)});pendingPicks.clear();doneAdmin('Registrations reviewed');break
 case 'moveMember':oneStudent=personRef;classroom=assignments[personRef]||'SS 3';go('progression');break
 case 'reviewMoves':case 'allStudents':return facultyAction(k,x,i,el)
 case 'applyMoves':{
 const next=val('progressType')==='Retain'?classroom:val('progressType')==='Graduate'?'Graduated':val('dest')
 moves.forEach(n=>assignments[n]=next);if(moves.includes(pupils[0]))profiles[0][1]=next+' · '+trackOf(pupils[0]);directoryTab=0;peopleClass=peopleTrack='All';doneAdmin('Progression saved · '+val('sessionYear'),'people');break}
 default:return false
 }
 return true
}
document.addEventListener('input',({target:t})=>{
 if(t.id==='peopleFind'){peopleQuery=t.value;$('#directoryRows').innerHTML=peopleRows()}
 if(/^pend\d+$/.test(t.id)){const n=pending[+t.id.slice(4)];t.checked?pendingPicks.add(n):pendingPicks.delete(n)}
 if(t.id==='originClass'){classroom=t.value;oneStudent='';render()}
})
document.addEventListener('change',({target:t})=>{
 if(t.id==='photoPersonFile'&&t.files[0]){
 const f=t.files[0];if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>6e6)return toast('Use an image under 6 MB.')
 newPhoto=URL.createObjectURL(f);$('[data-a=photoPerson]').innerHTML='<img class="avatar" src="'+newPhoto+'" alt="">'
 }
})
