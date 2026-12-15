// Deterministic point clouds. Every particle travels between corresponding points.
const clouds=new Map()
function pointField(name,N){
 const id=name+N
 if(clouds.has(id))return clouds.get(id)
 const cloud=[],sp=(x,p)=>Math.sign(x)*pow(abs(x),p)
 let seed=62717
 const rnd=()=>((seed=seed*16807%2147483647)/2147483647)
 for(let j=0;j<N;j++){
 const u=rnd(),v=rnd(),w=rnd(),a=TAU*u,d=j/N,L=d<.5?-1:1
 const box=(x,y,h,k,z=0,r=.46)=>[x+h*sp(cos(a),r),y+k*sp(sin(a),r),z]
 let x,y,z,b=1
 if(name==='robot'){
 const f=d*2%1
 if(f<.64){
 const h=.78+.22*v
 ;[x,y,z]=box(0,.06,.8*h,.6*h,.32*cos(v*2.8),.57)
 b=1.15-v*.26
 }else if(f<.77){
 ;[x,y,z]=box(L*.865,.07,.072*sqrt(v),.22*sqrt(v),.1*w,.65)
 }else if(f<.86){
 ;[x,y,z]=box(L*.252,-.005,.057*sqrt(v),.124*sqrt(v),.375,.8)
 }else if(f<.92){
 x=(u-.5)*.38;y=.255-x*x*1.55+.04*v;z=.387
 }else if(f<.955){x=.036*(u-.5);y=-.5-v*.25;z=0}
 else [x,y,z]=box(0,-.78,sqrt(v)*.085,sqrt(v)*.085,.03*w,1)
 }else if(name==='atom'){
 const k=j%3*TAU/3
 if(d<.15){const r=.18*sqrt(v);x=r*cos(a);y=r*sin(a);z=w*.15}
 else{const c=cos(a)*.96,s=.31*sin(a)+.061*(v-.5);x=c*cos(k)-s*sin(k);y=c*sin(k)+s*cos(k);z=.4*sin(a)}
 }else if(name==='book'){
 x=L*u*.86;y=(j%9)/8*.94-.49+.13*cos(u*4.1)-v*.055;z=(.5-u)*.26
 if(d*2%1<.18){x=(j%2===0?0:L*.86);y=w*.98-.49+(x===0?.11:-.09);z=(.5-abs(x))*.26}
 }else if(name==='chart'){
 const k=j%4,h=[.32,.61,.49,.85][k]
 x=(k-1.5)*.44+(u-.5)*.3;y=.7-v*h*1.7;z=.23*w
 if(d<.16){x=(v-.5)*1.8;y=.74+w*.03}
 }else if(name==='page'){
 if(d<.52)[x,y,z]=box(0,0,.61,.8,.08*v,.26)
 else{x=-.39+u*(j%5===0?.42:.79);y=(j%5-2)*.24+v*.062;z=.15}
 }else if(name==='tick'){
 x=-.78+u*1.56;y=.56-abs(x+.24)*1.14+(v-.5)*.16;z=w*.12
 }else if(name==='lens'){
 if(d<.74){const r=.55+v*.1;x=-.18+cos(a)*r;y=-.18+sin(a)*r;z=w*.14}
 else{x=.26+u*.55;y=x+(v-.5)*.2;z=.15}
 }else{
 const r=.62+.25*cos(3*a),t=v*TAU
 x=(r+.13*cos(t))*cos(a*2);y=(r+.13*cos(t))*sin(a*2);z=.45*sin(3*a)+.135*sin(t)
 }
 cloud.push([x,y,z,b])
 }
 clouds.set(id,cloud);return cloud
}
const sparkCanvas=(name='',small=false)=>`<canvas class="dots ${small?'microDots':''}" data-shape="${name}" aria-hidden="true" width="${small?180:620}" height="${small?180:480}"></canvas>`
function runParticles(c){
 if(!c||c.morph)return
 const mini=c.classList.contains('microDots'),N=mini?510:3200,W=c.width,H=c.height,ctx=c.getContext('2d'),birth=performance.now()
 const series=['robot','knot','atom','book','robot','chart','knot'],tint=getComputedStyle(c).color
 let name=c.dataset.shape||series[0],points=pointField(name,N),from=points,stamp=birth,last=0
 const out=points.map(p=>p.slice())
 c.morph=next=>{
 if(name===next)return
 from=out.map(p=>p.slice());name=next;points=pointField(name,N);stamp=performance.now()
 if(reduce.matches)draw(stamp)
 }
 function draw(now){
 if(!c.isConnected)return
 if(!reduce.matches)requestAnimationFrame(draw)
 if(!reduce.matches&&(now-last<28||document.hidden))return
 last=now
 const s=reduce.matches?0:(now-birth)*.001
 if(!mini)c.morph(series[Math.floor(s/3.45)%series.length])
 const phase=reduce.matches?1:(now-stamp)/(mini?435:1180)
 const spin=name==='knot'?s*.68:name==='atom'?sin(s)*.72:.33*sin(s*1.4),tilt=.17*cos(s*1.8)
 const sy=sin(spin),cy=cos(spin),sx=sin(tilt),cx=cos(tilt)
 ctx.clearRect(0,0,W,H);ctx.fillStyle=tint
 for(let i=0;i<N;i++){
 const a=from[i],b=points[i],u=smooth(phase*1.29-.29*(i%71)/71),m=4*u*(1-u)
 const p=out[i]
 for(let k=0;k<3;k++)p[k]=a[k]+(b[k]-a[k])*u
 const x=p[0]+.21*m*cos(i),y=p[1]+.21*m*sin(i),z=p[2]+.5*m*sin(i*3)
 const X=x*cy-z*sy,Z=x*sy+z*cy,Y=y*cx+Z*sx
 const scale=(mini?.43:.412)*H*(1+.16*Z),radius=(mini?2.48:1.93)*(.85+.28*sin(i*53.27)+Z*.24)*b[3]
 const blink=name==='robot'&&i/N*2%1>=.77&&i/N*2%1<.86&&u===1&&s%3.45>1.8&&s%3.45<1.96
 ctx.globalAlpha=cap(.75+Z*.41+.14*sin(i*16+s*2))
 ctx.beginPath();ctx.arc(W/2+scale*X,H*(.51+.024*sin(s*2.2))+scale*(blink?Y-y*.87:Y),radius,0,TAU);ctx.fill()
 }
 }
 draw(birth)
}
