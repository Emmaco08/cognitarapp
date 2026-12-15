// Each visual field keeps its serialized value in the existing form control.
const fieldSelector='#question,#opt0,#opt1,#opt2,#opt3,#passage,#why,#groupBody,#planStem,#planWhy,#planOpt0,#planOpt1,#planOpt2,#planOpt3'
const visualTemplates=templates.slice(0,8)
visualTemplates[6]=['Integral',['From','To','Expression'],['0','1','x²'],(a,b,c)=>'\\int_{'+a+'}^{'+b+'}'+c+'\\,dx']
let editFocus=null,fxState=null
function inlineFormula(expression){
 const html=renderMath(expression)
 const node=document.createElement('span')
 node.className='inlineMath';node.contentEditable='false';node.dataset.expression=expression
 node.setAttribute('role','button');node.tabIndex=0;node.setAttribute('aria-label','Edit equation')
 node.innerHTML=html||'<span>Review equation</span>'
 node.querySelectorAll('annotation').forEach(e=>e.remove())
 return node
}
function visualContent(s){
 const frag=document.createDocumentFragment()
 String(s).split(/(\$[^$\n]+\$)/g).forEach((t,j)=>{
 if(j%2){frag.append(inlineFormula(t.slice(1,-1)),document.createTextNode('\u200b'));return}
 for(const run of t.split(/(\*\*.+?\*\*|__.+?__|~~.+?~~)/g)){
 const tag=({'**':'b','__':'u','~~':'i'})[run.slice(0,2)]
 if(tag&&run.length>4&&run.slice(-2)===run.slice(0,2)){
 const element=document.createElement(tag);element.textContent=run.slice(2,-2);frag.append(element)
 }else if(run)frag.append(document.createTextNode(run))
 }
 })
 return frag
}
function visualValue(node){
 if(node.nodeType===3)return node.data.replace(/\u200b/g,'')
 if(node.classList?.contains('inlineMath'))return '$'+node.dataset.expression+'$'
 if(node.tagName==='BR')return '\n'
 const sym=({B:'**',STRONG:'**',I:'~~',EM:'~~',U:'__'})[node.tagName]||''
 return [...node.childNodes].map(c=>(c!==node.firstChild&&c.tagName==='DIV'?'\n':'')+visualValue(c)).join('').replace(/^([\s\S]*)$/,(_,s)=>sym+s+sym)
}
function paintField(el,s){el.replaceChildren(visualContent(s))}
function syncField(el){
 const raw=visualValue(el)
 $('#'+el.dataset.source).value=raw
 if(!raw&&el.textContent===''&&el.childNodes.length)el.replaceChildren()
 el.classList.toggle('hasMath',!!el.querySelector('.inlineMath'))
}
function mountFields(root){
 if(!teacher()&&!isEntrance())return
 for(const src of root.querySelectorAll(fieldSelector)){
 if(!src.matches('textarea,input')||src.hidden)continue
 const id=src.id,opt=/^(opt|planOpt)\d/.test(id),caption=src.getAttribute('aria-label')||src.placeholder||'Question text'
 const wrap=document.createElement('div')
 wrap.className='typeField'+(opt?' typeOption':'')
 const el=document.createElement('div')
 el.className='visualInput';el.contentEditable='true';el.id='edit-'+id;el.dataset.source=id
 el.setAttribute('role','textbox');el.setAttribute('aria-multiline','true');el.setAttribute('aria-label',caption)
 el.dataset.placeholder=src.placeholder||'Type here…'
 src.hidden=true;src.style.display='none';src.after(wrap);wrap.append(el)
 if(id!=='question')wrap.insertAdjacentHTML('beforeend',btn('fxOpen:'+id,'ƒ<span>x</span>','inlineFx','Insert formula in '+caption))
 src.labels?.forEach(l=>l.addEventListener('click',e=>{e.preventDefault();el.focus()}))
 paintField(el,src.value);syncField(el)
 }
}
function getFieldRange(el){
 const s=getSelection()
 if(s.rangeCount&&el.contains(s.getRangeAt(0).commonAncestorContainer))return s.getRangeAt(0).cloneRange()
 if(el.saved&&el.contains(el.saved.commonAncestorContainer))return el.saved.cloneRange()
 const r=document.createRange();r.selectNodeContents(el);r.collapse(false);return r
}
function insertPart(el,frag,range=getFieldRange(el)){
 el.focus({preventScroll:true})
 range.deleteContents()
 const end=frag.lastChild
 if(end){range.insertNode(frag);range.setStartAfter(end)}
 range.collapse(true)
 const sel=getSelection();sel.removeAllRanges();sel.addRange(range)
 el.saved=range.cloneRange();syncField(el)
}
document.addEventListener('selectionchange',()=>{
 const el=document.activeElement
 if(el?.classList.contains('visualInput')&&!fxState)el.saved=getFieldRange(el)
})
document.addEventListener('paste',e=>{
 const el=e.target.closest('.visualInput')
 if(!el)return
 e.preventDefault();insertPart(el,visualContent(e.clipboardData.getData('text/plain')))
})
document.addEventListener('drop',e=>{if(e.target.closest('.visualInput'))e.preventDefault()})
document.addEventListener('keydown',e=>{
 if(e.key==='Tab'&&fxState){
 const all=[...document.querySelectorAll('#formulaLayer button,#formulaLayer input')].filter(el=>!el.disabled)
 if(e.shiftKey&&e.target===all[0]){e.preventDefault();all.at(-1).focus()}
 else if(!e.shiftKey&&e.target===all.at(-1)){e.preventDefault();all[0].focus()}
 e.stopImmediatePropagation();return
 }
 if(e.key==='Escape'&&fxState){e.preventDefault();e.stopImmediatePropagation();endFx();return}
 if(e.key==='Enter'&&e.target.closest('.inlineMath')){e.preventDefault();e.target.closest('.inlineMath').click();return}
 const el=e.target.closest('.visualInput')
 if(!el||e.isComposing)return
 if(e.key==='Enter'){e.preventDefault();insertPart(el,visualContent('\n'));return}
 const r=getFieldRange(el)
 if(e.key==='Backspace'&&r.collapsed){
 const n=r.startContainer,i=r.startOffset
 const prev=n===el?n.childNodes[i-1]:n.nodeType===3&&!n.data.slice(0,i).replace(/\u200b/g,'')?n.previousSibling:null
 if(prev?.classList?.contains('inlineMath')){e.preventDefault();prev.remove();syncField(el)}
 }
},true)
document.addEventListener('input',e=>{
 const el=e.target.closest('.visualInput')
 if(el&&!e.isComposing){
 const r=getFieldRange(el),n=r.endContainer
 const token=n.nodeType===3?n.data.slice(0,r.endOffset).match(/\$([^$\n]+)\$$/):null
 if(token&&renderMath(token[1])){r.setStart(n,r.endOffset-token[0].length);insertPart(el,visualContent(token[0]),r)}
 syncField(el)
 }
 if(e.target.id==='fxKind')fxInputs()
 else if(e.target.matches('#fxInputs input')){fxState.last=e.target;fxDraw()}
})
document.addEventListener('focusin',e=>{
 if(e.target.matches('.visualInput'))editFocus=e.target
 if(e.target.matches('#fxInputs input')&&fxState)fxState.last=e.target
})
document.addEventListener('click',e=>{
 const node=e.target.closest('.inlineMath')
 if(node)openFx(node.closest('.visualInput'),node)
})
function parseFormula(node){
 const exp=node?.dataset.expression
 if(!exp)return [0,null]
 if(node.dataset.spec)return JSON.parse(node.dataset.spec)
 const rules=[/^\\frac\{(.+)\}\{(.+)\}$/, /^(.+?)\\frac\{(.+)\}\{(.+)\}$/, /^\\sqrt\[(.+)\]\{(.+)\}$/, /^\{(.+)\}\^\{(.+)\}$/, /^\{(.+)\}_\{(.+)\}$/, /^\\sum_\{(.+)\}\^\{(.+)\}(.+)$/, /^\\int_\{(.+)\}\^\{(.+)\}(.+)\\,dx$/, /^\\ce\{(.+)\}$/]
 for(let j=0;j<rules.length;j++){
 const m=exp.match(rules[j]);if(m&&m.slice(1).every(t=>!t.includes('\\')))return [j,m.slice(1)]
 }
 return [0,null]
}
function openFx(el,node=null){
 if(!el||fxState)return
 const range=getFieldRange(el)
 if(node)range.selectNode(node)
 const [kind,args]=parseFormula(node)
 fxState={el,range,node,oldPopup:popup,focus:document.activeElement}
 const host=document.createElement('div');host.id='formulaLayer'
 
 host.innerHTML=`<section class="sheet" role="dialog" aria-modal="true" aria-label="Formula builder"><div class="head"><h2>${node?'Edit formula':'Formula builder'}</h2>${circ('fxClose','x','Close')}</div>
 <div class="fxTypes">${visualTemplates.map(([t,,,],j)=>btn('fxSwitch:'+j,['½','2½','√','x²','x₂','∑','∫','H₂O'][j],'',t)).join('')}</div>
 <select id="fxKind" style="display:none" aria-label="Type">${visualTemplates.map(t=>'<option>'+t[0]+'</option>').join('')}</select>
 <div class="fxTitle"></div><div id="fxDisplay" aria-live="polite"></div><div id="fxInputs"></div>
 ${node&&!args?hintLine('Choose a template to replace the selected equation.'):''}
 <div class="fxActions">${node?circ('deleteFormula','trash','Remove equation'):''}${primary('insertFormula',node?'Update formula':'Insert formula','plus')}</div>
 ${subtitle('Symbols & formatting')}<div class="mathGrid">${['<b>B</b>','<i>I</i>','<u>U</u>'].map((s,j)=>btn('styleText:'+j,s)).join('')}${notation.map((s,j)=>btn('putSymbol:'+j,s)).join('')}</div></section>`
 $('#glass').append(host);host.addEventListener('click',e=>{if(e.target===host)endFx()})
 app.inert=true;overlay.inert=true;popup='formula';$('#fxKind').selectedIndex=kind;fxInputs(args)
 $('#formulaLayer button').focus({preventScroll:true})
}
function endFx(){
 const state=fxState
 if(!state)return
 fxState=null;$('#formulaLayer')?.remove();popup=state.oldPopup;app.inert=!!popup;overlay.inert=false
 if(state.el.isConnected){state.el.focus({preventScroll:true});const sel=getSelection();sel.removeAllRanges();sel.addRange(state.range)}
 return state
}
function fxInputs(values=null){
 const j=$('#fxKind').selectedIndex,[name,fields,examples]=visualTemplates[j]
 document.querySelectorAll('.fxTypes button').forEach((b,i)=>b.setAttribute('aria-pressed',j===i))
 $('.fxTitle').textContent=name
 $('#fxInputs').innerHTML=fields.map((t,j)=>'<div>'+field(t,'fx'+j,values?.[j]??examples[j])+'</div>').join('')
 fxState.last=null;fxDraw()
 motion($('#fxDisplay'),[{opacity:.2,transform:'scale(.9)'},{opacity:1,transform:'none'}],300)
}
function fxDraw(){
 const j=$('#fxKind').selectedIndex,[,fields,,fn]=visualTemplates[j],vs=fields.map((_,k)=>val('fx'+k)),expression=fn(...vs)
 const output=vs.every(Boolean)&&!expression.includes('$')&&renderMath(expression)
 $('#fxDisplay').innerHTML=output||'<small>Check your expression</small>'
 $('[data-a="insertFormula"]').disabled=!output
 return output?{expression,spec:[j,vs]}:null
}
function mathAction(k,x,i){
 if(k==='formula'||k==='fxOpen'){openFx($('#edit-'+(x||'question')));return true}
 if(!fxState)return false
 if(k==='fxSwitch'){$('#fxKind').selectedIndex=i;fxInputs();return true}
 if(k==='fxClose'){endFx();return true}
 if(k==='putSymbol'&&fxState.last){
 const input=fxState.last;input.setRangeText(notation[i],input.selectionStart,input.selectionEnd,'end');input.focus();fxDraw();return true
 }
 const {el,range,node}=fxState
 if(k==='styleText'){
 endFx()
 if(!node)document.execCommand(['bold','italic','underline'][i])
 syncField(el);return true
 }
 if(k==='deleteFormula'){endFx();range.deleteContents();syncField(el);return true}
 if(k==='putSymbol'){endFx();insertPart(el,visualContent(notation[i]),range);return true}
 if(k==='insertFormula'){
 const d=fxDraw();if(!d)return true
 const token=inlineFormula(d.expression);token.dataset.spec=JSON.stringify(d.spec)
 const frag=document.createDocumentFragment();frag.append(token,document.createTextNode('\u200b'))
 endFx();insertPart(el,frag,range)
 motion(token,[{opacity:.1,transform:'scale(.68)'},{transform:'scale(1.08)',offset:.7},{opacity:1,transform:'none'}],380)
 return true
 }
 return true
}
