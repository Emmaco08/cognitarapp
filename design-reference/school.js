
const schemes=[
 {name:'WAEC 9-point',desc:'West African examinations',labels:'A1 B2 B3 C4 C5 C6 D7 E8 F9',limits:[75,70,65,60,55,50,45,40,0]},
 {name:'Standard letter',desc:'Five grade bands',labels:'A B C D F',limits:[80,70,60,50,0]}
].map(s=>({...s,tiers:s.labels.split(' ').map((name,i)=>({name,min:s.limits[i],remark:''}))}))
let activeScheme=schemes[0],draftScheme,subjectIndex,schoolPic,backupRate='Weekly',optimized=false,licensed=true
const computedGrade=n=>activeScheme.tiers.find(t=>n>=t.min)?.name||'–'
const deptList=['General','Science','Arts','Commercial','Technical']
const catalog=subjects.map(name=>({name,code:name.slice(0,3).toUpperCase(),dept:'General',active:true}))
const curricula={NERDC:'Primary 1|Primary 2|Primary 3|Primary 4|Primary 5|Primary 6|JSS 1|JSS 2|JSS 3|SS 1|SS 2|SS 3',British:Array.from({length:13},(_,i)=>'Year '+(i+1)).join('|'),American:Array.from({length:12},(_,i)=>'Grade '+(i+1)).join('|')}
const snapshots=[{when:'Yesterday',data:{school,students:pupils.slice(),exams:papers.map(p=>p.name),teachers:teachers.slice()}}]
const dup=(list,v)=>list.some(n=>n.toLowerCase()===v.toLowerCase())
const saveSchoolBar=(a)=>primary(a,'Save changes','check')
function schoolView(){
 const r=schoolRules
 switch(page){
 case 'settings':return sub('School settings',btn('go:identity',(r.logo?'<img class="avatar" src="'+r.logo+'" alt="">':icon('grad',26))+'<span class="grow"><b>'+txt(schoolName)+'</b><small>'+txt(term)+'</small></span>'+icon('edit',18),'adIdentity')+
 subtitle('Academics')+adminLinks([['go:classSetup','layers','Class structure',classes.length+' classes'],['go:subjects','book','Subjects',subjects.length+' active'],['go:grading','trophy','Grading',txt(grading)],['go:releases','eye','Result visibility']])+
 subtitle('Policies')+adminLinks([['go:rules','shield','Exam & registration rules',r.strict+' monitoring'],['go:delegates','teacher','Entrance permissions'],['go:provider','sparkle','Question import AI',r.provider]])+subtitle('Data')+adminLinks([['go:backups','server','Cloud backups'],['go:importStatus','download','Desktop import'],['go:storage','folder','Database tools']]))
 case 'identity':schoolPic=r.logo;return sub('School details',`<div class="personPic">${btn('schoolPic',r.logo?'<img src="'+r.logo+'" class="avatar" alt="">':icon('upload',24),'','Upload crest')}<input hidden id="crestFile" type="file" accept="image/png,image/jpeg,image/webp">${link('noCrest','Remove crest')}</div>`+field('School name','identityName',schoolName)+field('Motto','motto',r.motto)+adminPair(field('Session','year',r.session),select('Term','term',['First term','Second term','Third term'],r.term))+field('Address','address',r.address)+field('Contact email','mail',r.mail,'','email')+field('Phone','phone',r.phone,'','tel'),saveSchoolBar('setIdentity'))
 case 'rules':return sub('School policies',subtitle('New exams')+select('Monitoring level','strict',['Low','Balanced','High'],r.strict)+field('Warnings before pause','maxWarn',r.limit,'','number')+check('Release scores on submission','immediate',r.immediate)+subtitle('Permissions')+select('Teachers adding students','enrol',['Direct','Approval required','Disabled'],enrolPolicy)+['Teachers can release results','Students can review answers','Teachers can use delegated entrance tools'].map((t,j)=>check(t,'permit'+j,policies[[0,1,3][j]])).join(''),saveSchoolBar('setRules'))
 case 'classSetup':return sub('Class structure',second('presets','Add from curriculum','layers')+subtitle('School classes','newClass','Add class')+adminLinks(classes.map((c,j)=>['classTools:'+j,'grad',txt(c),quantity(pupils.filter(n=>(assignments[n]||classes[0])===c).length,'student')])))
 case 'subjects':return sub('Subjects',second('seedSubjects','Load standard subjects','book')+subtitle('Catalogue','courseEdit','Add subject')+adminLinks(catalog.map((c,j)=>['courseEdit:'+j,'book',txt(c.name),txt(c.code)+' · '+c.dept,c.active?icon('chevron-right',16):tag('Archived')])))
 case 'grading':return sub('Grading systems',banner(txt(grading),'Active scheme',icon('trophy',25))+subtitle('Test a score')+field('Score out of 100','testGrade',72,'','number')+'<div id="gradePreview">'+gradePreview(72)+'</div>'+subtitle('Schemes','createScheme','Create')+adminLinks(schemes.map((s,i)=>['editScheme:'+i,'chart',txt(s.name),txt(s.desc)||s.tiers.length+' bands',s===activeScheme?tag('Active'):icon('chevron-right',16)])))
 case 'scheme':return sub('Grade bands',field('Scheme name','schemeName',draftScheme.name)+field('Description','schemeDesc',draftScheme.desc)+subtitle('Grade · Minimum · Remark','addTier','Add band')+'<div id="tiers">'+draftScheme.tiers.map(tierRow).join('')+'</div>'+note('Bands run up to the next minimum. Include a band starting at 0.'),second('saveScheme','Save')+primary('saveScheme:apply','Save & apply','check'))
 case 'provider':return sub('Question import AI',banner(r.provider,r.model?txt(r.model):'Default model',icon('sparkle',24))+select('Provider','providerName',['Shared pool','Gemini','Groq','NVIDIA NIM','OpenRouter'],r.provider)+field('Preferred model','modelName',r.model,'Automatic')+subtitle('Connection')+adminLinks([['testProvider','activity','Test connection'],['forgetProvider','key','Clear custom connection']])+note('School keys are managed on the desktop. Never paste an API key into a model name.'),saveSchoolBar('saveProvider'))
 case 'billing':return sub('Licence & payments',banner('School licence',code,adState(licensed?'Active':'Inactive',licensed))+tabular('',[['Account',schoolName],['Administrator',staff[0]],['Last backup',snapshots[0]?.when||'None'],['Next renewal','1 Sep 2027']])+actionGrid([['renew','key','Renew'],['redeem','mail','Activate'],['downloadApp','download','Desktop'],['copyId','copy','Copy ID']])+subtitle('Payment history')+adminLinks([['receipt','doc','Annual licence','1 Sep 2026 · Paid',icon('download',17)]]))
 case 'backups':return sub('Cloud backups',banner(snapshots.length+' of 10','Backup slots used',icon('server',25))+select('Automatic backups','backupRate',['Off','Daily','Weekly','Monthly'],backupRate)+subtitle('Restore points')+(snapshots.length?adminLinks(snapshots.map((s,j)=>['snapInfo:'+j,'folder',txt(s.when),Math.ceil(JSON.stringify(s.data).length/1024)+' KB · '+quantity(s.data.exams.length,'exam')])):note('No backups available.'))+gap+second('go:storage','Database tools','folder'),primary('makeSnap','Create backup','plus'))
 case 'storage':return sub('Database tools',banner('Database health',optimized?'Optimised just now':'Last checked yesterday',adState('Healthy',true))+adminStats([pupils.length,'Students'],[papers.length,'Exams'],[allScripts().length,'Scripts'])+adminLinks([['optimize','refresh','Optimise database'],['legacy','folder','Inspect legacy backup','Review records before importing'],['go:importStatus','download','Import cloud changes']]))
 case 'importStatus':return sub('Desktop import',banner(quantity(syncLog.length,'change'),syncLog.length?'Waiting for desktop import':'Up to date',icon('download',24))+note('On the school computer, open Cloud and choose Import from Cloud. Create a safety copy before merging.')+subtitle('Change log')+(syncLog.length?adminLinks(syncLog.map(s=>['','check-circle',txt(s)])):blankState('check-circle','All synced','New changes will appear here.')),syncLog.length?primary('sheet:sync','Confirm desktop import','download'):'')
 }
}
const tierRow=({name='',min='',remark=''})=>`<div class="tierRow"><input aria-label="Grade" value="${txt(name)}" maxlength="6"><input aria-label="Minimum" value="${min}" type="number"><input aria-label="Remark" value="${txt(remark)}">${circ('removeTier','minus','Remove band','tiny')}</div>`
function gradePreview(n){
 const t=activeScheme.tiers.find(t=>n>=t.min)
 return n===''||n>100||!t?note('Enter a score from 0 to 100.'):cell('','target','Grade '+txt(t.name),txt(t.remark)||'From '+t.min+'%')
}
function storeScheme(apply){
 const name=val('schemeName'),desc=val('schemeDesc'),tiers=Array.from(document.querySelectorAll('.tierRow'),el=>{const [name,m,remark]=Array.from(el.querySelectorAll('input'),t=>t.value.trim());return {name,min:m===''?NaN:+m,remark}}).sort((a,b)=>b.min-a.min)
 if(!name||schemes.some(s=>s!==draftScheme&&s.name===name)||!tiers.length||tiers.at(-1).min!==0||tiers.some((t,j)=>!t.name||/[<>]/.test(t.name)||!Number.isInteger(t.min)||t.min>100||tiers[j-1]?.min===t.min||tiers.some((a,i)=>i!==j&&a.name===t.name)))return toast('Use unique bands with minimums from 0 to 100.')
 Object.assign(draftScheme,{name,desc,tiers})
 if(!schemes.includes(draftScheme))schemes.push(draftScheme)
 if(apply)activeScheme=draftScheme
 grading=activeScheme.name
 doneAdmin('Grading saved','back')
}
function refreshCatalog(){subjects.splice(0,subjects.length,...catalog.filter(c=>c.active).map(c=>c.name))}
function schoolAction(k,x,i,el){
 const r=schoolRules
 switch(k){
 case 'schoolPic':$('#crestFile').click();break
 case 'noCrest':schoolPic='';$('[data-a=schoolPic]').innerHTML=icon('upload',24);break
 case 'setIdentity':if(!val('identityName')||!val('year')||/[<>]/.test(val('year'))||!$('#mail').checkValidity())return toast('Check school name, session and email.')||true
 schoolName=val('identityName');Object.assign(r,{session:val('year'),term:val('term'),logo:schoolPic})
 for(const key of ['address','phone','mail','motto'])r[key]=val(key)
 term=r.term+' · '+r.session;doneAdmin('School details saved','back');break
 case 'setRules':if(!validInt('maxWarn',1,100)){toast('Use a warning limit from 1 to 100.');break}
 enrolPolicy=val('enrol');policies=[saveField('permit0'),saveField('permit1'),enrolPolicy!=='Disabled',saveField('permit2')]
 Object.assign(r,{limit:+val('maxWarn'),strict:val('strict'),immediate:saveField('immediate')});doneAdmin('School policies saved','back');break
 case 'presets':sheet('preset','Add classes',select('Curriculum','curriculum',Object.keys(curricula))+note('Only missing classes will be added.')+gap+primary('applyClasses','Add classes','plus'));break
 case 'newClass':sheet('addClass','Add class',field('Class name','className')+gap+primary('applyClasses:custom','Add class','plus'));break
 case 'applyClasses':{
 const add=(x?[val('className')]:curricula[val('curriculum')].split('|')).filter(v=>v&&!dup(classes,v))
 if(!add.length){toast('Choose a new class name.');break}
 classes.push(...add);doneAdmin(add.length+' added to class structure');break}
 case 'classTools':sheet('classTools',txt(classes[i]),second('classPeople:'+i,'Student directory','users')+gap+second('removeClass:'+i,'Remove class','trash'));break
 case 'classPeople':close();peopleClass=classes[i];peopleTrack='All';directoryTab=0;peopleQuery='';go('people');break
 case 'removeClass':{
 const c=classes[i];if(!i||[...papers,...entryPapers].some(p=>p.cls===c)||Object.values(assignments).includes(c)||[...staffInfo.values()].some(t=>t.form===c||t.courses?.some(a=>a.cls===c))){toast('This class is still in use.');break}
 classes.splice(i,1);doneAdmin('Class removed');break}
 case 'seedSubjects':for(const name of 'Agricultural Science|Basic Science|Business Studies|Civic Education|Commerce|Computer Science|Economics|Financial Accounting|French|Geography|Government|History|Literature|Music|Physical Education|Religious Studies|Social Studies|Technical Drawing|Yoruba'.split('|'))if(!dup(catalog.map(c=>c.name),name))catalog.push({name,code:name.slice(0,3).toUpperCase(),dept:'General',active:true})
 refreshCatalog();doneAdmin('Subject catalogue updated');break
 case 'courseEdit':{
 subjectIndex=x==null||x===''?-1:i
 const c=catalog[subjectIndex]
 sheet('course','Subject details',field('Name','courseName',c?.name)+adminPair(field('Code','courseCode',c?.code),select('Department','courseDept',deptList,c?.dept))+gap+primary('courseSave','Save subject','check')+(c?gap+second('archiveSubject',c.active?'Archive':'Restore','folder')+gap+duo(second('mergeSubjects','Merge'),second('dropSubject','Delete')):''));break}
 case 'courseSave':{
 const name=val('courseName'),c=catalog[subjectIndex]
 if(!name||dup(catalog.filter(a=>a!==c).map(a=>a.name),name)){toast('Give the subject a unique name.');break}
 if(c)papers.forEach(p=>{if(p.subject===c.name)p.subject=name})
 const data={name,code:val('courseCode')||name.slice(0,3).toUpperCase(),dept:val('courseDept'),active:c?.active??true}
 if(c)Object.assign(c,data);else catalog.push(data)
 refreshCatalog();doneAdmin('Subject saved');break}
 case 'mergeSubjects':case 'archiveSubject':case 'dropSubject':case 'mergeInto':{
 const c=catalog[subjectIndex]
 if(subjects.length===1&&c.active){toast('Keep one active subject.');break}
 if(k==='mergeSubjects'){sheet('merge','Merge '+txt(c.name),select('Move exams to','destSubject',subjects.filter(t=>t!==c.name))+gap+primary('mergeInto','Merge subjects'));break}
 if(k==='archiveSubject')c.active=!c.active
 else{
 const linked=papers.filter(p=>p.subject===c.name)
 if(k==='dropSubject'&&linked.length){toast('Merge or archive a subject in use.');break}
 linked.forEach(p=>p.subject=val('destSubject'));catalog.splice(subjectIndex,1)}
 refreshCatalog();doneAdmin('Subject catalogue updated');break}
 case 'createScheme':case 'editScheme':draftScheme=k==='editScheme'?schemes[i]:{name:'',desc:'',tiers:[{min:50,name:'Pass'},{min:0,name:'Fail'}]};go('scheme');break
 case 'addTier':$('#tiers').insertAdjacentHTML('beforeend',tierRow({}));break
 case 'removeTier':el.closest('.tierRow').remove();break
 case 'saveScheme':storeScheme(x==='apply');break
 case 'testProvider':toast(val('providerName')==='Shared pool'?'Shared pool selected':'A desktop key is required for this provider.');break
 case 'forgetProvider':r.provider='Shared pool';r.model='';doneAdmin('Using shared pool');break
 case 'saveProvider':r.provider=val('providerName');r.model=val('modelName');doneAdmin('Provider preferences saved','back');break
 case 'renew':case 'downloadApp':window.open('https://cognitara.net/'+(k==='renew'?'license':'download'),'_blank','noopener');break
 case 'redeem':sheet('activation','Activate licence',field('Redemption code','voucher')+gap+primary('applyVoucher','Activate','key'));break
 case 'applyVoucher':if(!val('voucher')){toast('Enter a code.');break}licensed=true;doneAdmin('Licence activated');break
 case 'receipt':printable('Payment receipt','<h2>'+txt(schoolName)+'</h2><p>'+code+' · Annual licence · 1 Sep 2026 · Paid</p>');break
 case 'makeSnap':if(snapshots.length>=10){toast('Remove a backup before creating another.');break}
 snapshots.unshift({when:new Date().toLocaleString('en-GB'),data:{school:schoolName,students:[...pupils],teachers:[...teachers],exams:papers.map(p=>p.name),changes:syncLog.slice()}});doneAdmin('Backup created');break
 case 'snapInfo':sheet('snapshot','Backup details',note(txt(snapshots[i].when),'Download this archive for your records.')+gap+primary('exportSnap:'+i,'Download archive','download')+gap+second('dropSnap:'+i,'Delete backup','trash'));break
 case 'exportSnap':downloadFile('school-backup.json',JSON.stringify(snapshots[i].data),'application/json');close();break
 case 'dropSnap':confirmAdmin('Delete backup?',txt(snapshots[i].when)+' will be removed.','deleteSnap:'+i,'Delete backup','trash');break
 case 'deleteSnap':snapshots.splice(i,1);doneAdmin('Backup removed');break
 case 'optimize':optimized=true;doneAdmin('Database optimised');break
 case 'legacy':sheet('legacy','Legacy backup',note('2 students · No conflicts','Your current administrator account will be retained.')+gap+primary('mergeLegacy','Import records','download'));break
 case 'mergeLegacy':for(const n of ['Modupe Ajayi','Jacob Olu'])if(!pupils.includes(n))pupils.push(n)
 doneAdmin('Legacy records merged');break
 default:return false
 }
 return true
}
document.addEventListener('input',({target:t})=>{
 if(t.id==='testGrade')$('#gradePreview').innerHTML=gradePreview(t.value)
 if(t.id==='backupRate'){backupRate=t.value;change('Backup schedule updated');toast('Schedule saved')}
 if(t.id==='crestFile'&&t.files[0]){
 const f=t.files[0];if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>6e6)return toast('Choose a school crest under 6 MB.')
 schoolPic=URL.createObjectURL(f);$('[data-a=schoolPic]').innerHTML='<img class="avatar" src="'+schoolPic+'" alt="">'
 }
})

