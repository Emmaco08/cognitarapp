function calculator(){
 const p=exam()
 p.calcState??={terms:[],val:'0',fresh:false,eq:''}
 const keys=['C','±','%','÷','7','8','9','×','4','5','6','−','1','2','3','+','0','.','⌫','=']
 sheet('calc',p.calculator==='Scientific'?'Calculator · DEG':'Calculator',`<div class="calculatorFace">
 <div class="screenNum"><small id="expression"></small><strong id="display" aria-live="polite"></strong></div>
 ${p.calculator==='Scientific'?'<div class="scientific">'+['√','x²','sin','cos','tan','log','π'].map(k=>btn('key:'+k,k)).join('')+'</div>':''}
 <div class="keyPad">${keys.map((k,i)=>btn('key:'+k,keyLabel(k),k==='='?'equals':i%4===3?'operator':i<4?'functionKey':'',({'⌫':'Backspace','±':'Change sign','C':'Clear','÷':'Divide','×':'Multiply','−':'Subtract','+':'Add','%':'Percent','=':'Equals'})[k]||k)).join('')}</div></div>`)
 displayNumber()
}
function displayNumber(){
 const c=exam().calcState,d=$('#display')
 d.textContent=c.error?'Error':c.val
 $('#expression').textContent=c.error?'Cannot divide by zero':c.eq||c.terms.join(' ')||' '
 d.style.fontSize='';const size=parseFloat(getComputedStyle(d).fontSize)
 if(d.scrollWidth>d.clientWidth)d.style.fontSize=Math.max(20,Math.floor(size*(d.clientWidth-3)/d.scrollWidth))+'px'
 document.querySelectorAll('.keyPad .operator').forEach(el=>el.classList.toggle('engaged',c.fresh&&c.terms[c.terms.length-1]===el.dataset.a.slice(4)))
 d.scrollLeft=d.scrollWidth;$('#expression').scrollLeft=$('#expression').scrollWidth
}
function normalise(n){return String(+n.toPrecision(12))}
function compute(terms){
 let total=0,value=+terms[0]
 for(let j=1;j<terms.length;j+=2){
 const b=+terms[j+1]
 switch(terms[j]){
 case '×':value*=b;break
 case '÷':value/=b;break
 case '+':total+=value;value=b;break
 case '−':total+=value;value=-b;break
 }
 }
 return total+value
}
function pressKey(k){
 const c=exam().calcState
 if(!c||!$('#display'))return
 const key=[...document.querySelectorAll('.keyPad button')].find(el=>el.dataset.a==='key:'+k)
 motion(key,[{transform:'scale(.89)'},{transform:'scale(1.025)'},{transform:'none'}],220)
 if(k==='C'||c.error){Object.assign(c,{terms:[],val:'0',fresh:false,error:false,eq:''});if(k==='C')return displayNumber()}
 const angle=+c.val*Math.PI/180
 const scientific={'√':sqrt(+c.val),'x²':(+c.val)**2,sin:sin(angle),cos:cos(angle),tan:abs(cos(angle))<1e-13?NaN:Math.tan(angle),log:Math.log10(+c.val),'π':Math.PI}
 if(Object.hasOwn(scientific,k)){
 const y=scientific[k]
 if(!Number.isFinite(y)){toast('Outside the valid range.');return}
 c.val=normalise(abs(y)<1e-14?0:y);c.fresh=false;c.eq='';displayNumber();return
 }
 if(k==='='){
 if(!c.terms.length||c.fresh)return
 const expr=[...c.terms,c.val],n=compute(expr)
 if(!Number.isFinite(n))c.error=true
 else{
 c.eq=expr.join(' ')+' =';c.val=normalise(n);c.terms=[];c.fresh=true

 }
 motion($('#display'),[{transform:'translateY(12px)',opacity:.15},{transform:'none',opacity:1}],340)
 }else if(['+','−','×','÷'].includes(k)){
 if(c.fresh&&c.terms.length)c.terms[c.terms.length-1]=k
 else if(c.terms.length<80)c.terms.push(c.val,k)
 c.eq='';c.fresh=true
 }else if(k==='±'||k==='%'){
 if(k==='±')c.val=c.val.startsWith('-')?c.val.slice(1):'-'+c.val
 else{const n=c.terms.length,last=c.terms[n-1];c.val=normalise(+c.val/100*(['+','−'].includes(last)?compute(c.terms.slice(0,-1)):1))}
 c.eq='';c.fresh=false
 }else if(k==='⌫'){
 if(c.fresh&&c.terms.length){c.terms.pop();c.val=c.terms.pop()}
 else c.val=c.val.includes('e')||c.val.length===1||c.val.length===2&&c.val[0]==='-'?'0':c.val.slice(0,-1)
 c.eq='';c.fresh=false
 }else if(/^[0-9.]$/.test(k)){
 if(c.fresh||c.val.includes('e'))c.val='0'
 c.eq='';c.fresh=false
 if(c.val.length<13&&!(k==='.'&&c.val.includes('.')))c.val=(k!=='.'?c.val.replace(/^(-?)0$/,'$1'):c.val)+k
 }
 displayNumber()
}
function calculatorKeys(e){
 const k=({'Enter':'=','Backspace':'⌫','Delete':'C','c':'C','/':'÷','*':'×','-':'−'})[e.key]||e.key
 if(!/^[0-9.+=×÷−%⌫C]$/.test(k)||e.metaKey||e.ctrlKey)return false
 if(e.key==='Enter'&&e.target.closest('button')&&!e.target.closest('.keyPad')&&e.target!==$('.sheet button'))return false
 e.preventDefault();pressKey(k);return true
}
function keyLabel(key){
 const paths={
  '⌫':'M8.5 5H21.5V19H8.5L2 12Z M11 9L17 15M17 9L11 15',
  '÷':'M4 12H20M12 5.5h.01M12 18.5h.01',
  '×':'M6 6L18 18M18 6L6 18',
  '−':'M4.5 12H19.5',
  '+':'M4.5 12H19.5M12 4.5V19.5',
  '=':'M4 8.5H20M4 15.5H20',
  '±':'M6 9H18M12 3V15M6 20H18'
 }
 return paths[key]?`<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="${key==='⌫'?1.6:2.1}" aria-hidden="true"><path d="${paths[key]}"/></svg>`:key
}
