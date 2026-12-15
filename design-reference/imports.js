let imported=[],importTarget=null,skipCount=0
const csvPattern='section,question,option_a,option_b,option_c,option_d,correct_answer,explanation,mandatory\nAlgebra,Solve $2x+6=14$,3,4,5,6,B,Subtract six and divide by two,no'
function importScreen(){
 return sub('Import',title('Bring in questions',importTarget?txt(importTarget.name):'Create a paper from an existing document.')+
 (importTarget?'':field('Paper title','importTitle','','Exam title')+duo(select('Subject','subject',subjects),select('Class','class',classes,classroom)))+
 gap+btn('browseFile',icon('upload',25)+'<b id="fileHint">Choose a file</b><small>CSV, JSON, TXT, DOCX or PDF · 8 MB</small>','dropFile')+
 '<input id="importFile" type="file" style="display:none" accept=".csv,.json,.txt,.pdf,.docx">'+
 subtitle('Or paste text','template','CSV template')+'<textarea id="paste" rows="5" placeholder="1. Question&#10;A. First choice&#10;B. Second choice…&#10;Answer: B"></textarea>'+hintLine('Use four choices and one answer key. Check formulas after importing. Scanned pages need transcription.'),primary('readImport','Review import'))
}
function parseRows(raw){
 raw=raw.trim();let rows=[]
 if(/^[\[{]/.test(raw)){
 const js=JSON.parse(raw)
 rows=Array.isArray(js)?js:js.questions||desktopRows(js)
 }else if(/,/.test(raw.split('\n')[0])&&/option|,a,/i.test(raw.split('\n')[0])){
 let quoted=false,col='',row=[],keys
 for(let i=0;i<=raw.length;i++){
 const c=raw[i]||'\n'
 if(c==='"'){if(quoted&&raw[i+1]==='"'){i++;col+='"'}else quoted=!quoted}
 else if(!quoted&&(c===','||c==='\n')){
 row.push(col.trim());col=''
 if(c==='\n'){if(!keys)keys=row.map(s=>s.toLowerCase().replace(/\s+/g,'_'));else if(row.some(Boolean))rows.push(Object.fromEntries(keys.map((s,j)=>[s,row[j]])));row=[]}
 }else col+=c
 }
 }else{
 rows=raw.split(/\n\s*(?=\d+[.)]\s)/).map(block=>{
 const parts=block.replace(/^\d+[.)]\s*/,'').split(/\s+(?:[A-D][.)]|(?:answer|ans|correct answer)\s*[:\-])\s*/i)
 return {question:parts[0],options:parts.slice(1,5),answer:parts[5]}
 })
 }
 const valid=[]
 for(const v of rows){
 const t=String(v.question||v.text||v.t||'').trim(),o=[...'abcd'].map((l,j)=>String(v.options?.[j]??v.o?.[j]??v['option_'+l]??v['option'+(j+1)]??v['opt'+(j+1)]??v[l]??'').trim())
 const ans=String(v.correct_answer??v.answer??'').trim(),k=v.k??(/^[a-d]$/i.test(ans)?'ABCD'.indexOf(ans.toUpperCase()):/^[1-4]$/.test(ans)?+ans-1:o.indexOf(ans))
 if(t&&o.every(Boolean)&&Number.isInteger(k)&&k>=0&&k<4)valid.push({t,o,k,group:v.group?.name?{name:String(v.group.name),type:txt(v.group.type),body:String(v.group.body||""),instruction:String(v.group.instruction||""),pic:typeof v.group.pic==="string"&&v.group.pic.startsWith("blob:")?v.group.pic:""}:undefined,limit:v.limit||0,random:v.random!==false,pic:embeddedImage(v.img),year:String(v.year||''),novel:String(v.novel||''),topic:String(v.topic||''),section:String(v.section||''),p:String(v.passage||v.p||''),must:/^(true|yes|1)$/i.test(v.mandatory??v.must),level:levels.find(s=>s.toLowerCase()===String(v.difficulty||'').toLowerCase())||'Medium',why:String(v.explanation||v.why||'')})
 }
 skipCount=rows.length-valid.length
 if(!valid.length)throw Error('No complete questions found.')
 return valid
}
async function extractFile(file){
 if(file.size>8e6)throw Error('Size')
 if(/\.pdf$/i.test(file.name)){
 if(!window.pdfjsLib)await new Promise((resolve,reject)=>{const tag=document.createElement('script');tag.onload=resolve;tag.onerror=reject;tag.src='pdf.min.js';document.head.appendChild(tag)})
 pdfjsLib.GlobalWorkerOptions.workerSrc='pdf.worker.min.js'
 const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer(),isEvalSupported:false}).promise,lines=[]
 for(let j=1;j<=min(80,pdf.numPages);j++){
 const pg=await pdf.getPage(j),data=await pg.getTextContent()
 lines.push(data.items.map(v=>v.str+(v.hasEOL?'\n':' ')).join(''))
 }
 await pdf.destroy();return lines.join('\n')
 }
 if(/\.docx$/i.test(file.name)){
 const bytes=await file.arrayBuffer(),view=new DataView(bytes),short=j=>view.getUint16(j,true),long=j=>view.getUint32(j,true)
 for(let j=bytes.byteLength-22;j>=0;j--)if(long(j)===0x06054b50){
 for(let n=long(j+16);long(n)===0x02014b50;n+=46+short(n+28)+short(n+30)+short(n+32)){
 if(new TextDecoder().decode(bytes.slice(n+46,n+46+short(n+28)))!=='word/document.xml')continue
 const start=long(n+42),from=start+30+short(start+26)+short(start+28)
 if(long(n+24)>12e6)throw Error()
 const f=file.slice(from,from+long(n+20)),xml=short(n+10)===0?await f.text():await new Response(f.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
 return [...new DOMParser().parseFromString(xml,'application/xml').getElementsByTagName('w:p')].map(p=>p.textContent).join('\n')
 }break
 }
 throw Error('Document')
 }
 return file.text()
}
document.addEventListener('change',async({target:t})=>{
 if(!teacher()||!['importFile','uploadChat'].includes(t.id)||!t.files.length)return
 const f=t.files[0]
 try{
 const raw=await extractFile(f)
 if(!t.isConnected)return
 if(t.id==='uploadChat'){attachedItems=parseRows(raw);targetPaper=null;attached=f.name;repaint();prepare('Review these questions for a draft exam')}
 else{$('#paste').value=raw;$('#fileHint').textContent=f.name;if($('#importTitle')&&!val('importTitle'))$('#importTitle').value=f.name.replace(/\.[^.]+$/,'')}
 }catch{toast('Use a text document with four options and a key per question.')}
})
function importAction(k,x){
 switch(k){
 case 'go':if(x==='import')importTarget=null;return false
 case 'importHere':importTarget=exam();go('import');break
 case 'template':downloadFile('questions.csv',csvPattern,'text/csv');break
 case 'browseFile':$('#importFile').click();break
 case 'readImport':
 if(!importTarget&&!val('importTitle')){toast('Enter a title.');break}
 try{
 imported=parseRows(val('paste'))
 sheet('importReview','Review questions',hintLine(quantity(imported.length,'question')+' ready · '+skipCount+' skipped')+imported.map((v,j)=>'<details class="fold"><summary>'+check('Question '+(j+1),'includeQ'+j,true)+rich(v.t)+'</summary>'+inspect(v)+'</details>').join('')+primary('applyImport','Import selected','download'))
 }catch{toast('Check the format, four options and correct answer.')}break
 case 'applyImport':{
 const items=imported.filter((_,j)=>saveField('includeQ'+j))
 if(!items.length){toast('Select at least one item.');break}
 const p=importTarget||setupPaper({...paper(val('importTitle'),[],30,'doc',false),subject:val('subject'),cls:val('class'),release:false})
 if(!importTarget&&val('paste').startsWith('{')){
 const meta=JSON.parse(val('paste'))
 if(meta.sections){
 if(+meta.duration>=1&&+meta.duration<=600)p.mins=Math.floor(+meta.duration)
 if(tracks.includes(meta.specialisation))p.track=meta.specialisation
 if(+meta.maxWarnings>=1)p.warningLimit=Math.floor(+meta.maxWarnings)
 p.calculator=['None','Simple','Scientific'].find(t=>t.toLowerCase()===meta.calculator)||'Simple';p.calc=p.calculator!=='None'
 }
 }
 if(!importTarget&&items.every(v=>v.section))p.parts=[]
 items.forEach(v=>{
 v.section ||= p.parts[0].name
 if(!p.parts.some(s=>s.name===v.section))p.parts.push({...partDefaults(v.section),limit:max(0,Math.floor(+v.limit||0)),random:v.random})
 if(v.group){
 const g=p.bundles.find(g=>g.section===v.section&&g.name===v.group.name)||{...v.group,name:String(v.group.name),section:v.section,id:'g'+(++groupNumber)}
 if(!p.bundles.includes(g))p.bundles.push(g)
 v.bundle=g.id;delete v.group
 }
 p.qs.push(v)
 })
 if(importTarget){change('Questions imported');close();back()}else freshPaper(p)
 break}
 case 'exportPaper':desktopExport(exam()).catch(()=>toast('Could not export this file.'));close();break
 case 'jambFilePick':$('#jambFile').click();break
 case 'buildJamb':makeJamb();break
 default:return false
 }
 return true
}
function desktopRows(js){
 return js.sections.flatMap((s,i)=>{
 const section=String(s.name||'Section '+(i+1)),limit=max(0,Math.trunc(+s.questionsToShow||0)),random=s.randomize!==false&&s.randomize!==0
 const item=(v,group)=>({...v,section,limit,random,group})
 return [...(s.questions||[]).map(v=>item(v)),...(s.groups||[]).flatMap((g,j)=>{
 const group={name:String(g.name||'Group '+(j+1)),body:String(g.content||''),instruction:String(g.instruction||''),type:['Normal','Comprehension','Sequential'].find(t=>t.toLowerCase()===g.type)||'Normal',pic:embeddedImage(g.img)}
 return g.questions.map(v=>item(v,group))
 })]
 })
}
function embeddedImage(s){
 if(!/^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(s)||s.length>8e6)return ''
 return URL.createObjectURL(new Blob([Uint8Array.from(atob(s.split(',')[1]),c=>c.charCodeAt(0))],{type:s.slice(5,s.indexOf(';'))}))
}
async function desktopExport(p){
 const convert=async src=>{
 if(!src)return ''
 const blob=await (await fetch(picture(src))).blob()
 return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)})
 }
 const sections=await Promise.all(p.parts.map(async s=>{
 const questions=async g=>Promise.all(listing(p).filter(v=>v.section===s.name&&(g?v.bundle===g.id:!v.bundle)).map(async v=>({text:v.t,opt1:v.o[0],opt2:v.o[1],opt3:v.o[2],opt4:v.o[3],answer:v.k+1,mandatory:!!v.must,difficulty:v.level,passage:v.p,explanation:v.why,img:await convert(v.pic)})))
 return {name:s.name,questionsToShow:s.limit,randomize:+s.random,questions:await questions(null),groups:await Promise.all(p.bundles.filter(g=>g.section===s.name).map(async g=>({name:g.name,type:g.type.toLowerCase(),content:g.body,instruction:g.instruction,img:await convert(g.pic),questions:await questions(g)})))}
 }))
 downloadFile('exam.json',JSON.stringify({name:p.name,class:p.cls,specialisation:p.track||'General',subject:p.subject,duration:p.mins,maxWarnings:p.warningLimit||5,calculator:(p.calculator||(p.calc?'Simple':'None')).toLowerCase(),sections}),'application/json')
}
let jambBank=[]
function examBank(){
 return jambBank.length?jambBank:practiceSet().map((v,j)=>({...v,topic:['Vocabulary','Vocabulary','Grammar','Plant growth','Genetics','Plants','Elements','Elements','Acids and bases','Forces','Motion','Energy'][j]}))
}
function jambFilters(){
 const vs=examBank(),names=[...new Set(vs.map(v=>v.section))],topics=[...new Set(vs.map(v=>v.topic).filter(Boolean))],years=[...new Set(vs.map(v=>v.year).filter(Boolean))],novels=[...new Set(vs.map(v=>v.novel).filter(Boolean))]
 return subtitle('Subjects','jambFilePick','Load bank')+'<input hidden style="display:none" id="jambFile" type="file" accept=".csv,.json">'+names.map((g,j)=>check(txt(g)+' · '+quantity(vs.filter(v=>v.section===g).length,'question'),'examSub'+j,true)).join('')+select('Topic','topicSelect',['All topics',...topics])+duo(select('Year','yearSelect',['All years',...years]),select('Novel','novelSelect',['Any novel',...novels]))+hintLine('Use section names for subjects in CSV or JSON. Optional columns are topic, year, novel and difficulty.')
}
function jambStudio(){
 return sub('JAMB CBT',title('Build a test','Choose the subjects and format for your class.')+field('Paper title','jambName','UTME practice')+duo(select('Class','class',classes,classroom),field('Minutes','jambDur',20,'','number'))+select('Format','jambMode',['Custom practice','Full mock · 180 questions','Subject practice','Topic drill'])+
 '<div id="bankFilters">'+jambFilters()+'</div>'+field('Limit per subject · 0 for all','jLimit',0,'','number')+
 select('Order','jRandom',['Shuffle for each student','Same paper for class'])+check('Balance difficulty · 30 / 50 / 20','jBalance',true)+check('Show results immediately','jRelease')+note('A full mock needs 60 English questions and 40 questions in each of three other subjects.'),primary('buildJamb','Create draft','layers'))
}
function makeJamb(){
 const qs=examBank(),mode=$('#jambMode').selectedIndex,names=[...new Set(qs.map(v=>v.section))].filter((_,j)=>saveField('examSub'+j)),mins=+val('jambDur'),limit=+val('jLimit')
 if(!names.length||!val('jambName')||!Number.isInteger(mins)||mins<1||mins>600||!Number.isInteger(limit)||limit<0)return toast('Check the name, duration, limit and subjects.')
 if(mode===1&&(names.length!==4||names.filter(n=>/english/i.test(n)).length!==1))return toast('Choose English and three other subjects.')
 if(mode>=2&&names.length!==1)return toast('Select a single subject.')
 if(mode===3&&!$('#topicSelect').selectedIndex)return toast('Choose one topic for this drill.')
 const vs=qs.filter(v=>names.includes(v.section)&&['topic','year','novel'].every(key=>!$('#'+key+'Select').selectedIndex||v[key]===val(key+'Select')))
 const amount=n=>mode===1?/english/i.test(n)?60:40:limit
 const missing=names.find(n=>vs.filter(v=>v.section===n).length<max(1,amount(n)))
 if(missing)return toast('Add more matching questions for '+missing+'.')
 const p=setupPaper({...paper(val('jambName'),vs,mins,'layers',false),jamb:true,cls:val('class'),release:saveField('jRelease'),subject:names[0]})
 p.parts.forEach(s=>Object.assign(s,{random:!$('#jRandom').selectedIndex,limit:amount(s.name),balance:saveField('jBalance')?'Custom':'Off',mix:[30,50,20]}))
 freshPaper(p)
}
document.addEventListener('change',async({target:t})=>{
 if(t.id==='jambMode')$('#jambDur').value=t.selectedIndex===1?120:20
 if(t.id!=='jambFile'||!t.files[0])return
 try{
 const items=parseRows(await extractFile(t.files[0]))
 if(!t.isConnected)return
 if(items.some(v=>!v.section))throw Error()
 jambBank=items;$('#bankFilters').innerHTML=jambFilters();toast('Question bank loaded')
 }catch{toast('Add a section for every subject and check the answer keys.')}
})
