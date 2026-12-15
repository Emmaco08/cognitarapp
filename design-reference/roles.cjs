const {chromium}=require('playwright')
;(async()=>{
const b=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:[]})
try{
const p=await b.newPage({viewport:{width:320,height:640},isMobile:true,hasTouch:true,reducedMotion:'reduce'})
p.on('pageerror',e=>console.log('ERROR',e.message))
await p.route('**/*',r=>r.fulfill({path:'public/'+(r.request().url().endsWith('.js')?'equations.js':'index.html')}));await p.goto('http://localhost/')
await p.evaluate(()=>document.fonts.ready)
console.log(await p.evaluate(()=>{
 role=2;page='home';stack=[];render('still')
 const assert=(ok,msg)=>{if(!ok)throw Error(msg)}
 const before=JSON.stringify(papers)
 for(const n of ['create','import','jamb','compose','organise','bank','paperSettings','planEdit','attachView']){
 act('go:'+n)
 assert(page==='home','reached '+n)
 }
 for(const cmd of ['addQ','editQ:0','saveQ','saveNext','deleteQ','fromBank:0','copyQuestions','part:-1','bundle:0','saveExam','create','duplicatePaper','newGroup','savePart','saveBundle','importDraft','applyImport','importHere','buildJamb','applyDraft','approvePlan','planWizard','assignSave','sectionSave','sectionAdd','draftAssist','createJamb','deleteExam','sheet:create','sheet:library'])act(cmd)
 assert(before===JSON.stringify(papers),'changed regular content')
 act('nav:papers');act('paper:1');assert(!document.querySelector('[data-a="addQ"],[data-a="go:jamb"],[data-a^="editQ"]'),'JAMB write control')
 act('back');act('go:entrance');act('openEntry:0');act('addQ')
 assert(page==='compose'&&exam().ce,'wrong target')
 act('back');act('back');act('back')
 assert(!isEntrance()&&before===JSON.stringify(papers),'escaped entrance context')
 act('nav:people');act('peopleMode:1');act('personOpen:0');act('handover');act('giveAll')
 assert(papers[0].owner===teachers[1],'handover')
 act('nav:people');act('newPerson')
 for(const [id,v] of Object.entries({memberName:'New student',memberLogin:'new.user',memberPw:'password'}))document.getElementById(id).value=v
 act('storeMember');assert(pupils.includes('New student'),'add student')
 act('go:progression');act('allStudents');act('reviewMoves');act('applyMoves')
 assert(assignments['New student'],'progression')
 role=1;go('entrance','','root');act('openEntry:0')
 assert(document.querySelector('[data-a="addQ"]')&&!document.querySelector('[data-a="toggleEntry"]'),'delegation')
 return 'Admin authoring restrictions, CE editor isolation, handover, new student, progression and CE delegation passed'
}))
}finally{await b.close()}
})()
