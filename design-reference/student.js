const q=(t,o,k,p='',pic='',section='')=>({t,o:o.split('|'),k,p,pic,section})
const story='In a study of twenty bean seedlings, ten grew in direct light and ten in shade. The two groups received equal amounts of water each day. After six weeks, the first group averaged 18 cm in height and the second averaged 10 cm.'
const biology=[q('Which structure controls what enters and leaves a cell?','Cell wall|Cell membrane|Nucleus|Cytoplasm',1),q('Which factor did the class keep constant?','Light intensity|Plant height|Water supply|Leaf count',2,story),q('What is the shape of the molecule shown?','Single strand|Double helix|Triple helix|Closed ring',1,'DNA carries the genetic instructions for the development and functioning of living organisms.','dna'),q('Which organelle releases energy during aerobic respiration?','Ribosome|Chloroplast|Vacuole|Mitochondrion',3),q('Which tissue carries water from the roots of a plant?','Xylem|Phloem|Cambium|Epidermis',0)]
const jambQs=[q('Choose the word closest in meaning to “concise”.','Brief|Difficult|Complex|Vague',0,'','','English'),{...biology[1],section:'Biology'},q('What is the chemical symbol for sodium?','So|Na|Sn|S',1,'','','Chemistry'),q('What is the SI unit of force?','Watt|Joule|Newton|Pascal',2,'','','Physics')]
const maths=[q('If 3x + 2 = 17, find x.','3|4|5|6',2),q('Find the mean of 6, 7, 8 and 11.','6|7|8|9',2),q('Evaluate 5² − 3².','16|12|18|22',0)]
function paper(name,qs,mins,icon='doc',live=true){return {name,qs,mins,icon,live,cls:'SS 3',release:true,calc:true}}
let papers=[paper('Biology',biology,15,'activity'),{...paper('JAMB mock',practiceSet(),20,'layers'),jamb:true,release:false},paper('Mathematics',maths,10,'grid'),paper('Cell biology',biology.slice(1,3),10,'book',false)]
let results=[{name:'English Language',score:34,total:40,date:'11 Dec',open:true},{name:'Chemistry',score:38,total:40,date:'09 Dec',open:true},{name:'Geography',score:30,total:40,date:'07 Dec',open:false}]
let current=0,qi=0,reader=0,magnify=1,resultIdx=0
const exam=()=>isEntrance()?entryPaper:papers[current], task=()=>exam().qs[qi], count=p=>Object.keys(p.ans||{}).length
const eligible=p=>(!p.track||p.track==='General'||p.track===profiles[0][1].split(' · ')[1])&&p.live&&!p.done&&p.cls===(assignments[profiles[0][0]]||'SS 3')
const available=()=>papers.filter(eligible).sort((a,b)=>(b.publishedAt||0)-(a.publishedAt||0))
const percent=r=>Math.round(100*r.score/r.total)
const released=()=>results.filter(r=>r.open)
const mean=()=>!released().length?0:Math.round(released().reduce((a,r)=>a+percent(r),0)/(released().length||1))
const ring=n=>`<div class="ring"><svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="44" stroke="var(--rule)" fill="none" stroke-width="5"/><circle cx="50" cy="50" r="44" stroke="currentColor" stroke-linecap="round" fill="none" stroke-width="5" stroke-dasharray="${2.7646*n} 300" style="animation:draw 1.1s var(--ease)"/></svg><strong>${n}%</strong></div>`
const resultCell=(r,a='score')=>cell(a+':'+results.indexOf(r),'doc',txt(r.name),r.date+' · '+(r.open?r.score+' of '+r.total+' correct':'Awaiting release'),r.open?`<span class="score">${percent(r)}%</span>`:tag('Pending'))
const examCell=p=>cell('brief:'+papers.indexOf(p),p.icon,txt(p.name),p.mins+' min · '+quantity(studentSet(p).length,'question'),p.ans?tag('Resume'):icon('chevron-right',18))
function studentHome(){
 const a=available(),p=a.includes(featured)?featured:a.find(v=>v.ans)||a[0]
 if(!p)return caughtUpHome()
 return examBanner(p)+stats([a.filter(v=>!v.ans).length,'Available','nav:exams'],[results.length,'Completed','nav:results'],[mean()+'%','Average','go:summary'])+(a.length>1?subtitle('More exams','nav:exams')+a.filter(x=>x!==p).slice(0,2).map(examCell).join(''):'')+subtitle('Latest results','nav:results')+resultCell(results[0])
}
const timeText=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0')
const remaining=e=>Math.max(0,Math.ceil((e.end-(e.since||Date.now()))/1000))
function reference(v){return v.pic&&(reader||!v.p)?`<img alt="Question figure" src="${picture(v.pic)}">`:rich(v.p)+(v.groupPic?'<img alt="Group figure" src="'+picture(v.groupPic)+'">':'')}
