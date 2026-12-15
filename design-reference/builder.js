let selectedPart='',selectedBundle='',groupPhoto='',groupNumber=0
const levels=['Easy','Medium','Hard']
const partDefaults=name=>({name,active:true,random:true,limit:0,balance:'Automatic',mix:[30,40,30]})
const copyItem=v=>({...v,o:v.o.slice()})
function resetBuilder(){selectedPart='';selectedBundle='';imported=[]}
function setupPaper(p){
 if(!p.parts){
 p.subject=p.subject||(/math/i.test(p.name)?'Mathematics':'Biology')
 p.qs=p.qs.map(v=>({...copyItem(v),section:v.section||p.subject+' Questions'}))
 p.parts=[...new Set(p.qs.map(v=>v.section))].map(name=>({...partDefaults(name),random:!p.live&&!p.jamb}))
 if(!p.parts.length)p.parts.push(partDefaults(p.subject+' Questions'))
 p.bundles=[]
 }
 return p
}
function shuffleList(a){
 for(let j=a.length-1;j>0;j--){const k=Math.floor(Math.random()*(j+1));[a[j],a[k]]=[a[k],a[j]]}return a
}
function unpack(p,q){
 const g=p.bundles?.find(g=>g.id===q.bundle)
 return g?{...q,p:[g.name,g.instruction,g.body,q.p].filter(Boolean).join('\n\n'),pic:q.pic||g.pic,groupPic:q.pic?g.pic:''}:q
}
function assemble(p,preview=false){
 const source=listing(p)
 const assembled=p.parts.flatMap(s=>{
 if(!s.active)return []
 let units=new Map()
 source.filter(v=>v.section===s.name).forEach(v=>{const key=v.bundle||v;if(!units.has(key))units.set(key,[]);units.get(key).push(v)})
 const slots=[...units.values()],length=u=>u.reduce((n,v)=>n+v.length,0)
 if(s.random&&!preview)shuffleList(slots)
 const picked=slots.filter(u=>u.some(v=>v.must)),pool=slots.filter(u=>!picked.includes(u)),limit=s.limit||source.length
 let left=limit-length(picked)
 while(left>0&&pool.length){
 let candidates=pool.filter(u=>u.length<=left)
 if(!candidates.length)break
 if(s.balance!=='Off'&&s.limit){
 const ratio=s.balance==='Custom'?s.mix:[33,34,33],flat=picked.flat()
 const need=levels.map((l,j)=>ratio[j]*limit/100-flat.filter(v=>(v.level||'Medium')===l).length)
 const rank=u=>need[levels.indexOf(u[0].level||'Medium')]
 candidates.sort((a,b)=>rank(b)-rank(a))
 }
 const unit=candidates[0];picked.push(unit);pool.splice(pool.indexOf(unit),1);left-=unit.length
 }
 return slots.filter(u=>picked.includes(u)).flat().map(v=>unpack(p,v))
 })
 if(!p.ce||!p.totalLimit||assembled.length<=p.totalLimit)return assembled
 const units=new Map()
 for(const q of assembled){const key=q.bundle||q;if(!units.has(key))units.set(key,[]);units.get(key).push(q)}
 const groups=[...units.values()],keep=new Set(groups.filter(g=>g.some(v=>v.must)).flat())
 for(const g of groups)if(keep.size+g.length<=p.totalLimit)g.forEach(v=>keep.add(v))
 return assembled.filter(q=>keep.has(q))
}
function examSettings(p){
 return sub(p?'Exam settings':'New exam',title(p?'Paper details':'Set up your paper',p?txt(p.name):'Choose who will take this exam.')+
 field('Exam title','name',p?.name,'e.g. Midterm assessment')+select('Subject','subject',subjects,p?.subject)+duo(select('Class','class',classes,p?.cls||classroom),select('Track','examTrack',tracks,p?.track))+
 subtitle('Exam rules')+duo(field('Minutes','minutes',p?.mins||30,'','number','min="1" max="600"'),select('Calculator','calcType',['None','Simple','Scientific'],p?.calculator||(!p||p.calc?'Simple':'None')))+select('Results','release',['Hold for review','Release after submission'],(p?p.release:schoolRules.immediate)?'Release after submission':'')+
 '<details class="fold"><summary>Focus warnings</summary>'+field('Limit · Leave blank for school policy ('+schoolRules.limit+')','warningLimit',p?.warningLimit||'','5','number','min="1"')+hintLine('Switching away during the exam uses a warning.')+'</details>'+
 (!p?hintLine('Your first section will be ready when you add questions. You can start the exam after reviewing it.'):''),
 primary('saveExam',p?'Save changes':'Create paper',p?'check':'arrow'))
}
function desk(p){
 setupPaper(p)
 const list=listing(p),n=assemble(p,true).length
 return sub('Paper details',`<div class="paperCover"><div class="overline">${p.live?'Live':p.ended?'Stopped':'Draft'} · ${txt(p.cls)} · ${txt(p.track||'General')}</div><h2>${txt(p.name)}</h2><div>${n} of ${list.length} questions · ${p.mins} min</div></div>`+
 duo(second('go:organise','Structure','layers'),second('go:preview','Preview','eye'))+
 (p.live?gap+cell('go:live','activity','Live support','Manage active sittings'):subtitle('Question tools')+`<div class="quickTools">${[['go:bank','book','Bank'],['draftAssist','activity','Copilot'],['importHere','upload','Import'],['go:paperSettings','sliders','Settings']].map(([a,ic,t])=>btn(a,icon(ic)+t)).join('')}</div>`)+
 p.parts.map((s,j)=>{
 const vs=list.filter(v=>v.section===s.name)
 return subtitle(txt(s.name),p.live?'':'inSection:'+j,'+ Add')+hintLine(!s.active?'Hidden from students':(s.limit?'Show up to '+s.limit:'Show all')+(s.random?' · Shuffled':' · In order'))+
 (vs.map(v=>btn((p.live?'previewQ:':'editQ:')+list.indexOf(v),`<span class="qno">${String(list.indexOf(v)+1).padStart(2,'0')}</span><span class="grow"><b>${rich(v.t)}</b><small>${[v.level||'Medium',v.must?'Required':'',txt(p.bundles.find(g=>g.id===v.bundle)?.name),v.pic?'Image':'',v.p?'Passage':''].filter(Boolean).join(' · ')}</small></span>${icon('chevron-right',16)}`,'questionItem')).join('')||btn('inSection:'+j,'Add your first question '+icon('plus',18),'emptyPart'))
 }).join(''),p.live?second('sheet:stop','Stop exam','stop'):second('addQ','Question','plus')+primary('startPrompt','Start exam','play'),circ('morePaper','more','Paper actions'))
}
function arrange(p){
 return sub('Structure',title('Sections & groups',txt(p.name))+
 p.parts.map((s,j)=>`<article class="examPart"><div class="overline">Section ${j+1} · ${s.active?'Active':'Inactive'}</div>${facultyRow(p.live?'':'part:'+j,txt(s.name),quantity(listing(p).filter(v=>v.section===s.name).length,'question')+' · '+(s.limit?'Show '+s.limit:'Show all')+(s.random?' · Shuffle':''),p.live?'':'edit')}${p.bundles.filter(g=>g.section===s.name).map(g=>cell(p.live?'':'bundle:'+p.bundles.indexOf(g),'layers',txt(g.name),g.type+' · '+quantity(listing(p).filter(v=>v.bundle===g.id).length,'question'))).join('')}${p.live?'':duo(link('newGroup:'+j,'Add group','plus'),link('inSection:'+j,'Question','plus'))}</article>`).join('')+hintLine('Questions in a group stay together. Required groups can exceed the section limit.'),p.live?'':primary('part:-1','New section','plus'))
}
function partEditor(p,i){
 const s=p.parts[i]||partDefaults('')
 sheet('part',i<0?'New section':'Edit section',field('Name','partName',s.name,'e.g. Reading skills')+
 field('Questions per student · 0 for all','limit',s.limit,'','number','min="0"')+check('Shuffle question order','random',s.random)+check('Include in exam','enabled',s.active)+select('Difficulty balance','balance',['Automatic','Custom','Off'],s.balance)+
 `<div id="mix" class="thirds" ${s.balance!=='Custom'?'hidden':''}>${levels.map((l,j)=>field(l+' %','ratio'+j,s.mix[j],'','number')).join('')}</div>`+gap+primary('savePart:'+i,'Save section','check')+(i>=0&&p.parts.length>1?gap+duo(second('orderPart:'+i,'Move up','chevron-up'),second('dropPart:'+i,'Delete','trash')):''))
}
function bundleEditor(p,i,section){
 const g=p.bundles[i]||{section}
 groupPhoto=g.pic||'';formulaTarget='groupBody'
 sheet('bundle',i<0?'New group':'Edit group',field('Group name','groupName',g.name,'e.g. Passage A')+select('Group type','groupType',['Normal','Comprehension','Sequential'],g.type)+hintLine('Normal keeps a set together. Comprehension shares a passage. Sequential keeps a fixed order.')+
 field('Instructions','groupRules',g.instruction,'Answer all questions in this group')+`<label for="groupBody">Shared text or passage</label><textarea id="groupBody" rows="4" placeholder="Enter shared material…">${txt(g.body)}</textarea><input type="file" id="groupFile" accept="image/jpeg,image/png,image/webp" style="display:none"><div id="groupImage">${groupImage()}</div>`+
 second('addGroupPic','Attach image','upload')+gap+primary('saveBundle:'+i,'Save group','check')+(i>=0?gap+duo(second('inGroup:'+i,'Question','plus'),second('dropGroup:'+i,'Ungroup','layers')):''))
}
function groupImage(){return groupPhoto?`<div class="imageEdit"><img alt="Shared figure" src="${picture(groupPhoto)}">${circ('clearGroupPic','trash','Remove image')}</div>`:''}
function groupPick(p,s,id){
 const items=p.bundles.filter(g=>g.section===s)
 return select('Group','groupPick',['No group',...items.map(g=>g.name)],items.find(g=>g.id===id)?.name)
}
function writeQuestion(p){
 const v=p.qs[editIndex]||{},section=v.section||selectedPart||p.parts[0].name
 formulaTarget='question'
 return composer().replace('Save question<','Save<').replace(/<details class="extraEdit"[\s\S]*?<\/details>/,()=>`<details class="extraEdit" ${v.why?'open':''}><summary>Answer explanation</summary><textarea id="why" rows="3" aria-label="Explanation">${txt(v.why)}</textarea></details>`)
 .replace('<div class="writer">',()=>duo('<div>'+select('Section','sectionPick',p.parts.map(s=>s.name),section)+'</div>','<div id="bundlePicker">'+groupPick(p,section,v.bundle||selectedBundle)+'</div>')+gap+'<div class="writer">')
 .replace('data-a="symbols"','data-a="formula"').replace('>x²</button>','>ƒx Formula</button>')
 .replace('<h3 class="keyTitle">',()=>select('Difficulty','level',levels,v.level||'Medium')+check('Always include this question','mandatory',v.must)+'<h3 class="keyTitle">')
 .replace('<div class="foot">','<div class="foot">'+(editIndex<0?second('saveNext','Save & next'):''))
}
function editedItem(){
 const v=edited(),s=val('sectionPick')
 return {...v,section:s,bundle:$('#groupPick').selectedIndex?exam().bundles.find(g=>g.section===s&&g.name===val('groupPick'))?.id:'',level:val('level'),must:saveField('mandatory')}
}
function paperPreview(p){
 const vs=listing(p),v=vs[previewQ]
 if(!v)return sub('Preview',note('Add a question to preview this paper.'))
 return sub('Answer key',title('Question '+(previewQ+1)+' of '+vs.length,txt(v.section))+inspect(unpack(p,v)),(previewQ?circ('prevPreview','chevron-left','Previous'):'')+(previewQ<vs.length-1?primary('nextPreview','Next'):primary('back','Done','check')))
}
const bankItems=()=>[...biology,...maths,...practiceSet()].filter((v,i,a)=>a.findIndex(w=>v.t===w.t)===i)
function bankScreen(){
 return sub('Question bank',title('Reuse questions','Choose items to copy into your paper.')+select('Section','bankPart',exam().parts.map(s=>s.name))+
 bankItems().map((v,j)=>check(txt(v.t),'bankQ'+j)).join(''),primary('copyQuestions','Add selected','plus'))
}
function builderAction(k,x,i){
 const p=exam()
 switch(k){
 case 'saveExam':{
 const mins=+val('minutes'),name=val('name'),warningLimit=+val('warningLimit')||schoolRules.limit,calculator=val('calcType')
 if(!name||!Number.isInteger(mins)||mins<1||mins>600||!Number.isInteger(warningLimit)||warningLimit<0){toast('Enter a title, 1–600 minutes and a valid warning limit.');break}
 const data={mins,name,warningLimit,calculator,calc:calculator!=='None',cls:val('class'),track:val('examTrack'),subject:val('subject'),release:$('#release').selectedIndex===1}
 if(page==='create')freshPaper(setupPaper({...paper(name,[],mins,'doc',false),...data}))
 else {Object.assign(p,data);change('Exam settings updated');back()}break}
 case 'paper':resetBuilder();return false
 case 'morePaper':sheet('paperActions','Paper actions',cell('duplicatePaper','copy','Duplicate as draft')+cell('exportPaper','download','Export questions','JSON')+cell('examStats:'+current,'chart','Exam analytics')+(p.live?'':cell('removePaper','trash','Delete paper')));break
 case 'duplicatePaper':freshPaper({...paper(p.name+' · Copy',listing(p).map(copyItem),p.mins,p.icon,false),...Object.fromEntries(['parts','bundles','cls','subject','jamb','track','release','calc','warningLimit','calculator'].map(k=>[k,structuredClone(p[k])]))});break
 case 'removePaper':sheet('delete','Delete paper?',note(txt(p.name)+' and its questions will be removed.')+primary('confirmRemove','Delete paper','trash'));break
 case 'confirmRemove':if(p.live||papers.length===1){toast('Keep at least one paper in the library.');break}papers.splice(current,1);current=0;change(p.name+' removed');go('papers','','root');break
 case 'startPrompt':{
 const n=assemble(p,true).length
 if(!n){toast('Include questions in an active section first.');break}
 sheet('startPaper','Start this exam?',title(txt(p.name),txt(p.cls)+' · '+txt(p.track||'General'))+stats([n,'Questions'],[p.mins,'Minutes'],[p.parts.filter(s=>s.active).length,'Sections'])+note((p.release?'Scores appear after submission.':'You will release scores manually.')+' Stop the exam before making changes.')+primary('publish','Start exam','play'));break}
 case 'publish':if(p.done){for(const key of ['ans','done','uid','end','since','flags','paused','warnings','request'])delete p[key]}p.ended=false;close();return false
 case 'stop':if(p.ans&&!p.done)return false
 if(p.original){p.qs=p.original;delete p.original}p.ended=true;return false
 case 'part':partEditor(p,i);break
 case 'orderPart':if(!i){toast('Already at the top');break}p.parts.splice(i-1,0,...p.parts.splice(i,1));close();repaint();break
 case 'dropPart':{
 const s=p.parts[i]
 if(p.parts.length===1){toast("Keep at least one section.");break}
 if(p.qs.some(v=>v.section===s.name)||p.bundles.some(g=>g.section===s.name)){toast('Move the questions and groups first.');break}
 p.parts.splice(i,1);close();repaint();break}
 case 'savePart':{
 const name=val('partName'),limit=+val('limit'),balance=val('balance'),mix=levels.map((_,j)=>+val('ratio'+j))
 if(!name||p.parts.some((v,j)=>j!==i&&v.name===name)||!Number.isInteger(limit)||limit<0){toast('Use a unique name and a whole number limit.');break}
 if(balance==='Custom'&&(mix.some(n=>n<0)||mix.reduce((a,b)=>a+b)!==100)){toast('Percentages must add up to 100.');break}
 const s={name,limit,random:saveField('random'),active:saveField('enabled'),balance,mix}
 if(i<0)p.parts.push(s)
 else{[...p.qs,...p.bundles].filter(v=>v.section===p.parts[i].name).forEach(v=>v.section=name);p.parts[i]=s}
 change('Section saved');close();repaint();break}
 case 'newGroup':selectedPart=p.parts[i].name;bundleEditor(p,-1,selectedPart);break
 case 'bundle':selectedPart=p.bundles[i].section;bundleEditor(p,i);break
 case 'addGroupPic':$('#groupFile').click();break
 case 'clearGroupPic':groupPhoto='';$('#groupImage').innerHTML='';break
 case 'saveBundle':{
 const name=val('groupName'),body=val('groupBody'),type=val('groupType')
 if(!name||name==='No group'||p.bundles.some((g,j)=>j!==i&&g.name===name&&g.section===selectedPart)){toast('Choose a unique group name.');break}
 if(type==='Comprehension'&&!body&&!groupPhoto){toast('Add a passage or image.');break}
 const g={id:p.bundles[i]?.id||'g'+(++groupNumber),section:selectedPart,instruction:val('groupRules'),name,type,body,pic:groupPhoto}
 if(i<0)p.bundles.push(g);else p.bundles[i]=g
 change('Group saved');close();repaint();toast('Group saved');break}
 case 'dropGroup':p.qs.filter(v=>v.bundle===p.bundles[i].id).forEach(v=>Object.assign(v,unpack(p,v),{bundle:''}));p.bundles.splice(i,1);close();repaint();break
 case 'addQ':case 'inSection':case 'inGroup':case 'editQ':
 if(p.live){toast('Stop the exam to edit it.');break}
 selectedBundle=k==='inGroup'?p.bundles[i].id:''
 selectedPart=k==='inGroup'?p.bundles[i].section:k==='inSection'?p.parts[i].name:p.parts[0].name
 editIndex=k==='editQ'?i:-1;go('compose');break
 case 'inspectQ':sheet('questionView','Question preview',inspect(unpack(p,editedItem()))+gap+primary('close','Back to editor','edit'));break
 case 'saveNext':case 'saveQ':{
 const v=editedItem()
 if(!v.t||v.o.some(t=>!t)||v.k<0){toast('Enter a question, four choices and the correct letter.');break}
 if(editIndex>=0)p.qs[editIndex]=v;else p.qs.push(v)
 selectedBundle=v.bundle;selectedPart=v.section;change('Question saved')
 if(k==='saveNext'){editIndex=-1;render()}else back()
 toast('Question saved');break}
 case 'copyQuestions':{
 const vs=bankItems().filter((_,j)=>saveField('bankQ'+j))
 if(!vs.length){toast('Choose at least one question.');break}
 p.qs.push(...vs.map(v=>({...copyItem(v),section:val('bankPart')})));change('Questions copied');back();break}
 default:return false
 }
 return true
}
document.addEventListener('change',({target:t})=>{
 if(t.id==='sectionPick'&&$('#bundlePicker'))$('#bundlePicker').innerHTML=groupPick(exam(),t.value,'')
 if(t.id==='balance')$('#mix').hidden=t.value!=='Custom'
 if(t.id==='groupFile'&&t.files[0]){
 const f=t.files[0]
 if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>6e6)return toast('Choose an image under 6 MB.')
 groupPhoto=URL.createObjectURL(f);$('#groupImage').innerHTML=groupImage()
 }
})
function studentSet(p){return !p.parts||p.ans?p.qs:assemble(p,true)}
