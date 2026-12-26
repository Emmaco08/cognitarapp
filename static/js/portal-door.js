(() => {
  const clock = document.querySelector('#liveClock');
  function tick() {
    clock.textContent = new Date().toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'});
  }
  tick();
  setInterval(tick, 10000);
  const canvas = document.querySelector('#welcomeCanvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  let frame, last = -100, tilt = 0, aim = 0;
  // A stack of individually curved leaves, projected around a shared spine.
  function paint(now) {
    if (!quiet.matches && !document.hidden) frame = requestAnimationFrame(paint);
    if (now - last < 32) return;
    last = now;
    const w = canvas.clientWidth, h = canvas.clientHeight, dpi = Math.min(devicePixelRatio,2);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w*dpi) || canvas.height !== Math.round(h*dpi)) {
      canvas.width = Math.round(w*dpi); canvas.height = Math.round(h*dpi);
    }
    ctx.setTransform(dpi,0,0,dpi,0,0);
    ctx.clearRect(0,0,w,h);
    const t = quiet.matches ? 0 : now/1700;
    tilt += (aim-tilt)*.07;
    const scale = Math.min(w/530,h/435);
    ctx.translate(w*.5,h*.51);
    ctx.scale(scale,scale);
    ctx.rotate(-.13+tilt*.13+Math.sin(t)*.032);
    for (let ring=0;ring<3;ring++) {
      ctx.beginPath();
      ctx.setLineDash([2,7]);
      ctx.ellipse(0,0,271+ring*16,156+ring*13,-.46,0,Math.PI*2);
      ctx.strokeStyle='rgba(255,255,255,.26)';
      ctx.stroke();
      ctx.setLineDash([]);
      const a = t*.35+ring*Math.PI*.85;
      ctx.save();ctx.rotate(-.46);
      ctx.beginPath();ctx.arc((271+ring*16)*Math.cos(a),(156+ring*13)*Math.sin(a),3,0,Math.PI*2);
      ctx.fillStyle='#fff';ctx.fill();ctx.restore();
    }
    ctx.translate(0,38+6*Math.sin(t*1.6));
    for (const side of [-1,1]) {
      ctx.save();ctx.scale(side,1);
      for (let j=0;j<=22;j++) {
        const f=j/22;
        const y=115-32*f, x=216-39*f*f;
        const bend=32+f*98+f*f*19*Math.sin(t*1.65+side*.6+f*2)+tilt*side*18*f;
        ctx.beginPath();ctx.moveTo(0,y);
        ctx.bezierCurveTo(48,y-bend*.85,118,y-bend,x,y-bend+15);
        ctx.lineTo(x-10,y-bend-117);
        ctx.bezierCurveTo(108,y-bend-132,42,y-bend*.85-132,0,y-132);
        ctx.closePath();
        ctx.fillStyle='#161616';ctx.fill();
        ctx.strokeStyle='rgba(255,255,255,'+(.3+f*.65)+')';ctx.lineWidth=1.22;ctx.stroke();
        if (j===22) {
          for(let k=0;k<10;k++){
            ctx.beginPath();
            ctx.moveTo(18,y-bend*.26-k*10-14);
            ctx.bezierCurveTo(50,y-bend*.8-k*10-15,99,y-bend-k*10-8,156,y-bend-k*10-6);
            ctx.strokeStyle='rgba(255,255,255,.46)';ctx.lineWidth=.95;ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
  }
  function start(){cancelAnimationFrame(frame);last=-100;paint(performance.now());}
  canvas.addEventListener('pointermove',e=>{aim=e.offsetX/canvas.clientWidth-.5;});
  canvas.addEventListener('pointerleave',()=>{aim=0;});
  new ResizeObserver(start).observe(canvas);
  quiet.addEventListener('change',start);
  document.addEventListener('visibilitychange',start);
  start();
})();
