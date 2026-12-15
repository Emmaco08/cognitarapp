function grade(r){
 if(!r.open)return 'Pending'
 if(activeScheme)return txt(computedGrade(percent(r)))
 const n=percent(r)
 if(grading==='WAEC 9-point')return ['A1','B2','B3','C4','C5','C6','D7','E8','F9'][[75,70,65,60,55,50,45,40,0].findIndex(k=>n>=k)]
 return ['A','B','C','D','E','F'][[70,60,50,45,40,0].findIndex(k=>n>=k)]
}
function transcript(){
 const scores=released(),avg=mean(),best=scores.slice().sort((a,b)=>percent(b)-percent(a))[0]
 const rows=results.filter(r=>!selectedTab||r.open===(selectedTab===1))
 const ticks=Array.from({length:61},(_,i)=>`<path d="M90 13v${i%5===0?16:9}" transform="rotate(${i*4.5-135} 90 90)" style="--tick:${i};opacity:${i<Math.round(avg*.61)?1:.22}"/>`).join('')
 return root('My results',`<div class="performance"><div class="dial">
 <svg viewBox="0 0 180 164" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" fill="none">${ticks}</svg>
 <div><strong data-number="${avg}">${scores.length?avg+'%':'–'}</strong><span>Term average</span></div></div>
 <div class="scoreFacts">${btn('go:summary','<small>Released</small><b>'+scores.length+' of '+results.length+'</b>','fact') }
 ${best?btn('score:'+results.indexOf(best),'<small>Highest score</small><b>'+percent(best)+'% '+icon('arrow-up-right',16)+'</b>','fact'):''}</div></div>
 ${subtitle('Transcript','go:summary','Details')}${tabs('tab',['All results','Released','Pending'],selectedTab)}
 <div class="transcript">${rows.map((r,i)=>btn('score:'+results.indexOf(r),`<span class="letter ${r.open?'':'held'}">${r.open?grade(r):icon('clock',20)}</span><span class="grow"><b>${txt(r.name)}</b><small>${r.date} · ${r.open?r.score+' of '+r.total+' correct':'Awaiting release'}</small>${r.open?progress(percent(r)):''}</span>${r.open?'<strong>'+percent(r)+'%</strong>':''}${icon('chevron-right',15)}`,'cell')).join('')||note('No results in this view.')}</div>`,'',term)
}
function animateScores(){
 const d=$('[data-number]')
 if(!d||!released().length||reduce.matches)return
 const start=performance.now()
 function step(t){
 if(!d.isConnected)return
 let f=cap((t-start)/950);d.textContent=Math.round(+d.dataset.number*(1-(1-f)**3))+'%'
 if(f<1)requestAnimationFrame(step)
 }
 requestAnimationFrame(step)
}
const picture=src=>art[src]||(/^blob:/.test(src)?src:'')
let newImage=''
function composer(){
 const p=exam(),v=p.qs[editIndex]||q('','|||',-1)
 newImage=v.pic||''
 const tools=`<div class="editorTools">${btn('symbols','x²','', 'Insert notation')}${btn('passageOpen',icon('book',16)+'Passage')}${btn('figurePick',icon('upload',16)+'Image')}</div>`
 const content=`<div class="editContext"><div class="micro">${txt(p.name)}</div><h2>Question ${(editIndex<0?p.qs.length:editIndex)+1}</h2></div>
 <div class="writer"><textarea id="question" aria-label="Question" rows="3" placeholder="Write your question here…">${txt(v.t)}</textarea>${tools}</div>
 <input type="file" id="figureFile" accept="image/jpeg,image/png,image/webp" hidden style="display:none"><div id="figurePreview">${imagePreview()}</div>
 <details class="passageEdit" ${v.p?'open':''}><summary>Reading passage</summary>${p.qs.some(j=>j.p)?link('reusePassage','Choose existing passage','copy'):''}<textarea id="passage" rows="4" placeholder="Enter the passage here…" aria-label="Reading passage">${txt(v.p)}</textarea></details>
 <h3 class="keyTitle">Answer choices</h3><p class="hint">Tap a letter to mark the correct answer.</p>
 ${v.o.map((o,j)=>`<div class="answerEntry">${btn('correct:'+j,'ABCD'[j],'square circle '+(v.k===j?'on':''),'Mark '+('ABCD'[j])+' correct','aria-pressed="'+(v.k===j)+'"')}<textarea id="opt${j}" rows="1" aria-label="Option ${'ABCD'[j]}" placeholder="Option ${'ABCD'[j]}">${txt(o)}</textarea>${icon('check-circle',18)}</div>`).join('')}
 <details class="extraEdit" ${v.why?'open':''}><summary>Explanation & section</summary>${select('Section','sectionPick',['Unassigned',...new Set([...(p.sections||[]),...p.qs.map(j=>j.section).filter(Boolean)])],v.section)}<label for="why">Explanation</label><textarea rows="3" id="why" placeholder="Explain the correct answer">${txt(v.why||'')}</textarea></details>`
 return sub(editIndex<0?'New question':'Edit question',content,circ('inspectQ','eye','Preview question')+primary('saveQ','Save question','check'),editIndex<0?'':circ('sheet:deleteQ','trash','Remove question'))
}
function imagePreview(){return newImage?`<div class="imageEdit"><img src="${picture(newImage)}" alt="Question figure">${circ('figureClear','trash','Remove image')}</div>`:''}
function edited(){
 const key=$('.answerEntry .on')
 return {t:val('question'),o:[0,1,2,3].map(j=>val('opt'+j)),k:key?+key.dataset.a.split(':')[1]:-1,p:val('passage'),pic:newImage,why:val('why'),section:$('#sectionPick').selectedIndex?val('sectionPick'):(exam().jamb?'Practice':'')}
}
function inspect(v){
 return (v.groupPic?'<div class="reader"><img alt="Group figure" src="'+picture(v.groupPic)+'"></div>':'')+(v.p?note(rich(v.p),'Passage'):'')+(v.pic?`<div class="reader"><img src="${picture(v.pic)}" alt="Question figure"></div>`:'')+`<h3>${rich(v.t||'Question')}</h3>`+v.o.map((s,j)=>`<div class="option ${j===v.k?'on':''}"><b>${'ABCD'[j]}</b>${rich(s||'…')}${j===v.k?icon('check'):''}</div>`).join('')+(v.why?note(rich(v.why),'Explanation'):'')
}
document.addEventListener('change',e=>{
 if(e.target.id!=='figureFile')return
 const f=e.target.files[0]
 if(!f)return
 if(!/^image\/(jpeg|png|webp)$/.test(f.type)||f.size>6e6)return toast('Choose a JPEG, PNG or WebP up to 6 MB.')
 newImage=URL.createObjectURL(f);$('#figurePreview').innerHTML=imagePreview()
})
document.addEventListener('input',e=>{
 if(e.target.matches('.answerEntry textarea,#question,#ask')){
 e.target.style.height='auto';e.target.style.height=Math.min(e.target.scrollHeight+2,e.target.id==='ask'?106:200)+'px'
 }
})
function workAction(k,x,i,el){
 const p=exam(),passages=[...new Set((p?.qs||[]).map(v=>v.p).filter(Boolean))]
 switch(k){
 case 'passageOpen':$('.passageEdit').open=true;($('#edit-passage')||$('#passage')).focus();break
 case 'figurePick':$('#figureFile').click();break
 case 'figureClear':newImage='';$('#figureFile').value='';$('#figurePreview').innerHTML='';break
 case 'reusePassage':sheet('passages','Reuse a passage',passages.map((s,j)=>cell('pickPassage:'+j,'book','Passage '+(j+1),txt(s.slice(0,95)))).join(''));break
 case 'pickPassage':$('#passage').value=passages[i];if($('#edit-passage'))paintField($('#edit-passage'),passages[i]);dismiss();break
 case 'inspectQ':sheet('questionView','Question preview',inspect(edited())+gap+primary('close','Back to editor','edit'));break
 case 'saveQ':{
 const v=edited()
 if(!v.t||v.o.some(o=>!o))return toast('Complete the question and four choices.')||true
 if(v.k<0)return toast('Tap the letter of the correct answer.')||true
 if(editIndex>=0)p.qs[editIndex]=v;else p.qs.push(v)
 change('Question saved to '+p.name);back();toast('Question saved');break}
 default:return false
 }
 return true
}
