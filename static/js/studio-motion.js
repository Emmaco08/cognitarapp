(() => {
 if (window.studioMotion) return;
 window.studioMotion = true;
 const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
 function sculpture(el,signal){
 const ctx=el.getContext('2d'),host=el.parentNode,calm=reduced()||host.classList.contains('off'),pi=Math.PI,{sin,cos}=Math;
 let mx=0,my=0,dx=0,dy=0,raf,t0=performance.now(),last=-1e4;
 host.addEventListener('pointermove',ev=>{const b=host.getBoundingClientRect();mx=((ev.clientX-b.left)/b.width-.5)*.7;my=((ev.clientY-b.top)/b.height-.5)*.6},{signal});
 host.addEventListener('pointerleave',()=>{mx=my=0},{signal});
 function draw(t){
 if(!el.isConnected)return;
 if(!calm)raf=requestAnimationFrame(draw);
 if(t-last<32||document.hidden)return;last=t;
 const w=el.clientWidth,H=el.clientHeight,r=Math.min(w/2.42,H/1.95),d=Math.min(window.devicePixelRatio||1,2);
 if(el.width!==Math.round(w*d)||el.height!==Math.round(H*d)){el.width=Math.round(w*d);el.height=Math.round(H*d)}
 ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,H);ctx.translate(w*.51,H*.49);
 dx+=(mx-dx)*.075;dy+=(my-dy)*.075;
 let clock=calm?0:(t-t0)*.00033;
 if(host.classList.contains('student')){
   const scale=Math.min(w/340,H/268);
   ctx.scale(scale,scale);ctx.translate(0,30+Math.sin(clock*4)*4);
   ctx.rotate(-.13+dx*.4);
   const a=.43+dy*.4;
   // Leaves of an open book, fanning gently around the spine.
   for(let side of [-1,1]){
     ctx.save();ctx.scale(side,1);
     for(let j=0;j<17;j++){
       const p=j/16,y=49-33*p,fan=14*Math.sin(clock*3+p)*p,bend=32+23*p+fan;
       ctx.beginPath();
       ctx.moveTo(0,y+32);
       ctx.bezierCurveTo(38,y+32-bend,70,y+25-bend,117,y+14-bend);
       ctx.lineTo(117-32*a,y-66-bend);
       ctx.bezierCurveTo(70,y-54-bend,38,y-48-bend,0,y-49);
       ctx.closePath();ctx.fillStyle='#161616';ctx.fill();ctx.lineWidth=1;
       ctx.strokeStyle='rgba(255,255,255,'+(.25+.63*p)+')';ctx.stroke();
       if(j===16)for(let k=0;k<6;k++){
         ctx.beginPath();ctx.moveTo(13,y+12-9*k);
         ctx.bezierCurveTo(36,y+18-bend-9*k,68,y+12-bend-9*k,97-k*2,y+6-bend-9*k);
         ctx.strokeStyle='rgba(255,255,255,.43)';ctx.stroke()
       }
     }
     ctx.restore()
   }
   return;
 }
 if(host.classList.contains('admin')){
   ctx.rotate(-.25+dx);const size=Math.min(w*.35,H*.424),ct=cos(.34+dy),st=sin(.34+dy);
   for(let row=-22;row<=22;row++){
     const lat=row*Math.PI/46,qty=Math.round(94*cos(lat));
     for(let col=0;col<qty;col++){
       const lon=2*pi*col/qty+clock+dx,X=sin(lon)*cos(lat),Y=sin(lat),Z=cos(lon)*cos(lat);
       const depth=Z*ct+Y*st;ctx.fillStyle='rgba(255,255,255,'+(.12+.8*Math.max(0,depth))+')';
       ctx.beginPath();ctx.arc(X*size,(Y*ct-Z*st)*size,1.15+.57*depth,0,pi*2);ctx.fill()
     }
   }
   return
 }
 const tilt=.76+.18*sin(clock)+dy, pitch=-.59+.17*cos(clock*.68)+dx;
 const layers=[],freq=host.classList.contains('student')?2:3;
 for(let n=0;n<106;n++){
 const a=n*2*pi/106,ca=cos(a),sa=sin(a),f=freq*a+clock*1.42,ring=.735+.075*sin(f),tube=.285+.07*cos(f),z=.17*sin(f),pts=[];
 for(let j=0;j<44;j++){
 const b=j*pi/22,rad=ring+tube*cos(b),u=ca*rad,v=sa*rad,l=z+tube*sin(b);
 const yy=v*cos(tilt)-l*sin(tilt),zz=v*sin(tilt)+l*cos(tilt),s=r*(1+.12*zz);
 pts.push([(u*cos(pitch)-yy*sin(pitch))*s,(u*sin(pitch)+yy*cos(pitch))*s])
 }
 layers.push([sa*ring*sin(tilt)+z*cos(tilt),pts,a]);
 }
 layers.sort((a,b)=>a[0]-b[0]);
 for(const [z,pts,a] of layers){
 ctx.beginPath();for(const [x,y] of pts)ctx.lineTo(x,y);ctx.closePath();
 ctx.fillStyle='rgba(12,12,12,.28)';ctx.fill();ctx.lineWidth=.96;
 ctx.strokeStyle='rgba(255,255,255,'+(.57+.4*z+.17*sin(a*3-clock))+')';ctx.stroke()
 }
 }
 draw(t0);signal.addEventListener('abort',()=>cancelAnimationFrame(raf),{once:true})
 }

 let controller;
 function mount(){
   controller?.abort();
   controller = new AbortController();
   const {signal}=controller;
   const canvas=document.querySelector('.studio-focus canvas');
   if (canvas) sculpture(canvas,signal);
   if (reduced()) return;
   document.querySelectorAll('.studio-focus,.focus-side,.studio-quick>a,.st-workspace>.st-col,.ls-kpi').forEach((node,i) => {
     node.animate([{opacity:0,translate:'0 10px'},{opacity:1,translate:'0 0'}],
       {duration:380,delay:Math.min(i,5)*44,easing:'cubic-bezier(.15,.7,.22,1)',fill:'backwards'});
   });
 }
 document.addEventListener('ct:pjax:complete',mount);
 window.addEventListener('pageshow',mount);
 if(document.readyState==='complete') mount();
})();
