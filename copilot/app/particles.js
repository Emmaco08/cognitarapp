const {PI,sin,cos,sqrt,pow,min,max,abs,floor}=Math,T=2*PI
const reduced=matchMedia('(prefers-reduced-motion: reduce)')
const smooth=n=>{n=min(1,max(n,0));return n*n*(3-2*n)}
const artNames=['robot','lotus','mobius','shell','saturn','waves','bloom','helix','torus','prism','butterfly','lantern','trefoil']
const glyphs={robot:'robot',read:'pages',draft:'doc',verify:'check-circle',search:'search',analyse:'chart',learn:'layers',writing:'edit',people:'users',saving:'server',help:'help',scan:'scan',time:'clock',plan:'sliders',school:'grad'}
const fields={}
function model(key,count){
 let id=key+count
 if(fields[id])return fields[id]
 let seed=714
 const rand=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
 let arr=[],pixels=[]
 if(glyphs[key]){
 const c=document.createElement('canvas');c.width=c.height=140
 const ctx=c.getContext('2d')
 ctx.scale(5,5);ctx.translate(2,2);ctx.lineWidth=1.8;ctx.lineCap='round';ctx.lineJoin='round'
 const svg=document.querySelector('#i-'+glyphs[key])
 for(let el of svg.querySelectorAll('path,circle,line,rect,polyline,polygon')){
  const g=n=>Number(el.getAttribute(n)),a=el.localName
  if(a==='path'){ctx.stroke(new Path2D(el.getAttribute('d')));continue}
  ctx.beginPath()
  if(a==='circle')ctx.arc(g('cx'),g('cy'),g('r'),0,T)
  if(a==='line'){ctx.moveTo(g('x1'),g('y1'));ctx.lineTo(g('x2'),g('y2'))}
  if(a==='rect')ctx.roundRect(g('x'),g('y'),g('width'),g('height'),g('rx'))
  if(a.startsWith('poly')){const p=el.getAttribute('points').split(/[ ,]+/).map(Number);for(let i=0;i<p.length;i+=2)ctx.lineTo(p[i],p[i+1]);if(a==='polygon')ctx.closePath()}
  ctx.stroke()
 }
 const data=ctx.getImageData(0,0,140,140).data
 for(let i=0;i<140*140;i++)if(data[i*4+3]>120)pixels.push(i)
 }
 for(let j=0;j<count;j++){
 const u=(j%100)/100*T,v=floor(j/100)/max(1,count/100)*T,w=v/T-.5,q=rand(),r=rand(),s=rand()
 let x,y,z,b
 switch(key){
 case 'trefoil':
 b=.61+.225*cos(3*u)+.145*cos(v);x=b*cos(2*u);y=b*sin(2*u);z=.42*sin(3*u)+.215*sin(v);break
 case 'lotus':
 b=.7+.21*sin(v)*sin(5*u);x=b*cos(u);y=b*sin(u)*.88;z=.49*cos(5*u+v)+.13*sin(v);break
 case 'mobius':
 b=.68+w*.64*cos(1.5*u);x=b*cos(u);y=b*sin(u);z=.28*sin(3*u)+w*.85*sin(1.5*u);break
 case 'shell':
 b=.71+.191*cos(7*u+v)+.078*cos(4*v);x=b*cos(u);y=b*sin(u);z=.52*sin(v)+.22*cos(7*u);break
 case 'saturn':
 if(j%4){x=.69*sqrt(1-4*w*w)*cos(u);y=.69*w*2;z=.69*sqrt(1-4*w*w)*sin(u)}
 else{x=(1+w*.25)*cos(u+v);y=.32*sin(u+v);z=.7*sin(u+v)}break
 case 'waves':x=.99*cos(u);y=.5*sin(2*u+v*.65)+.26*w;z=.48*sin(u)+w*.64;break
 case 'bloom':
 b=.62+.32*cos(4*u+v);x=b*cos(u);y=b*sin(u);z=.36*sin(4*u+v)+.22*sin(v*2);break
 case 'helix':x=.89*(u/PI-1);y=(.44+.16*cos(v))*sin(u*2+(j%2)*PI)+.15*sin(v);z=.48*cos(u*2+(j%2)*PI);break
 case 'torus':x=(.61+.31*cos(v))*cos(u);y=(.61+.31*cos(v))*sin(u);z=.33*sin(v)+.25*sin(3*u);break
 case 'prism':b=.64+.17*cos(3*u+v);x=b*cos(u);y=w*1.35;z=b*sin(u);break
 case 'butterfly':x=.94*sin(u)*(.86+.15*cos(v));y=.62*sin(2*u)*cos(v)+.18*sin(3*u);z=.51*sin(v)*cos(u);break
 case 'lantern':x=.62*cos(u)*(.83+.24*cos(v*2));y=.88*sin(v);z=.65*sin(u)*cos(v);break
 default:if(pixels.length){const m=pixels[floor(q*pixels.length)];x=(m%140-70)/62;y=(floor(m/140)-70)/62;z=.18*s}else{x=.8*cos(T*q);y=.8*sin(T*q);z=.4}
 }
 arr.push([x,y,z,q,r,s])
 }
 return fields[id]=arr
}
function cloud(el,first,mini=false){
 const ctx=el.getContext('2d'),n=mini?590:4600
 el.dataset.shape=first
 let next=first,pts=model(next,n),from=pts,out=pts.map(p=>p.slice()),born=performance.now(),mark=born-1800,last=0,change=born,dx=0,dy=0,focus=0
 let order=artNames.filter(k=>k!==first).sort(()=>Math.random()-.5)
 el.morph=name=>{if(next===name)return;el.dataset.shape=name;next=name;from=out.map(p=>p.slice());pts=model(next,n);mark=performance.now();if(reduced.matches)paint(mark+2000)}
 el.onpointermove=e=>{let a=el.getBoundingClientRect();dx=(e.clientX-a.left)/a.width-.5;dy=(e.clientY-a.top)/a.height-.5;focus=performance.now()}
 function paint(t){
  if(!el.isConnected)return
  if(!reduced.matches)requestAnimationFrame(paint)
  if(document.hidden||(!reduced.matches&&t-last<26))return
  last=t
  if(!mini&&!reduced.matches&&t-change>4800){order.push(next);el.morph(order.shift());change=t}
  const a=el.clientWidth,b=el.clientHeight,d=min(2,devicePixelRatio)
  if(el.width!==Math.round(a*d)||el.height!==Math.round(b*d)){el.width=Math.round(a*d);el.height=Math.round(b*d)}
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,a,b)
  let time=reduced.matches?1:(t-born)/1000,pulse=1-smooth((t-focus)/1150)
  const yaw=mini||next==='robot'?.13*sin(time*3):.44*sin(time*.76)+dx*pulse, tilt=mini||next==='robot'?.12*cos(time*2):.42*sin(.64*time+.4)+dy*pulse
  const cs=cos(yaw),sn=sin(yaw),ct=cos(tilt),st=sin(tilt),roll=mini||next==='robot'?0:time*.24-.48,cr=cos(roll),sr=sin(roll)
  const radius=mini?b*.5:min(a*.32,b*.48),phase=(t-mark)/(mini?450:1350)
  ctx.fillStyle=getComputedStyle(el).color
  for(let j=0;j<n;j++){
   const p=pts[j],f=from[j],o=out[j],u=smooth(phase*1.38-.38*p[3]),m=4*u*(1-u)
   for(let k=0;k<3;k++)o[k]=f[k]*(1-u)+p[k]*u
   let x=o[0]+m*.29*cos(j),y=o[1]+m*.31*sin(j),z=o[2]+m*.32*cos(j*3)
   const ax=x*cs-z*sn,az=x*sn+z*cs,ay=y*ct-az*st,depth=az*ct+y*st
   const glint=pow(max(0,cos(time*1.9+ax*4+ay*3)),12)
   const R=radius*(1+.12*depth+(mini?0:.024*sin(time*2.1+ay*5)))
   ctx.globalAlpha=min(1,max(.09,(mini?.7:.51)+.59*depth+.25*glint))
   const size=mini?1.45+p[4]*.5:.68+.67*p[4]+depth*.37+glint*.24
   ctx.fillRect(a*.5+R*(ax*cr-ay*sr),b*.5+R*(ax*sr+ay*cr),size,size)
  }
 }
 paint(born)
}
