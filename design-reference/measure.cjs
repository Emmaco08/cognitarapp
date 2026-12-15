// Executed inside Chromium. Styles are shared by index within one file.
module.exports=function measure(){
 const children=[],styles=[],lookup=new Map(),indices=new Map()
 const props='display position zIndex overflowX overflowY opacity backgroundColor backgroundImage color borderTop borderRight borderBottom borderLeft borderRadius boxShadow padding margin gap alignItems alignSelf justifyContent flexDirection flexWrap flexGrow flexShrink flexBasis gridTemplateColumns gridTemplateRows textAlign fontFamily fontSize lineHeight letterSpacing fontWeight fontStyle whiteSpace textTransform textOverflow objectFit transform transformOrigin minWidth minHeight maxWidth maxHeight textDecorationLine appearance backdropFilter'.split(' ')
 function collect(el,pseudo){
  const css=getComputedStyle(el,pseudo)
  if(pseudo&&['none','normal'].includes(css.content))return
  const record=Object.fromEntries(props.map(k=>[k,css[k]]))
  if(record.backgroundImage.includes('data:'))record.backgroundImage='embedded asset'
  if(pseudo)Object.assign(record,{content:css.content,width:css.width,height:css.height,inset:css.inset})
  const key=JSON.stringify(record)
  if(!lookup.has(key)){lookup.set(key,styles.length);styles.push(record)}
  return lookup.get(key)
 }
 const rounded=n=>Math.round(n*100)/100
 const box=r=>[r.left,r.top,r.width,r.height].map(rounded)
 for(const el of [document.querySelector('#glass'),...document.querySelectorAll('#glass *')]){
  if(el.namespaceURI.includes('svg')&&el.tagName!=='svg'||el.closest('[hidden],select option'))continue
  const r=el.getBoundingClientRect()
  if(!r.width||!r.height||getComputedStyle(el).visibility==='hidden')continue
  let parent=el.parentElement
  while(parent&&!indices.has(parent))parent=parent.parentElement
  const i=children.length
  indices.set(el,i)
  const row={i,parent:parent?indices.get(parent):null,tag:el.localName,id:el.id||undefined,classes:el.getAttribute('class')||undefined,
  bounds:box(r),styles:collect(el),before:collect(el,'::before'),after:collect(el,'::after'),action:el.dataset.a,
  icon:el.localName==='svg'?el.querySelector('use')?.getAttribute('href'):undefined}
  const attrs={}
  for(const a of ['aria-label','aria-checked','aria-pressed','aria-current','aria-invalid','aria-disabled','role','type','placeholder','inputmode','for','autocomplete','enterkeyhint'])if(el.hasAttribute(a))attrs[a]=el.getAttribute(a)
  if(el.disabled)attrs.disabled=true
  if(el.checked)attrs.checked=true
  if(el.inert)attrs.inert=true
  if(el.localName==='select')attrs.selection=el.selectedIndex
  if(Object.keys(attrs).length)row.attributes=attrs
  if(el.scrollHeight>el.clientHeight+1||el.scrollWidth>el.clientWidth+1)row.contentSize=[el.scrollWidth,el.scrollHeight]
  const texts=[]
  for(const node of el.childNodes){
   if(node.nodeType!==3||!node.textContent.trim())continue
   const range=document.createRange();range.selectNodeContents(node)
   texts.push({text:node.textContent,lines:[...range.getClientRects()].map(box)})
  }
  if(texts.length)row.text=texts
  children.push(row)
 }
 return {viewport:[innerWidth,innerHeight],theme:document.body.classList.contains('dark')?'dark':'light',units:'CSS px, bounds [x,y,width,height] in viewport coordinates',nodes:children,styles}
}

