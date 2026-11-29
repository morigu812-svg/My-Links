/* Presentation preference only; no account/session data is accessed. */
(()=>{
 'use strict';
 const key='linkBaseDisplayModeV1';
 const root=document.documentElement;
 const dialog=document.getElementById('displayModeDialog');
 const trigger=document.getElementById('displayModeSettings');
 if(!dialog||!trigger)return;
 const radios=Array.from(dialog.querySelectorAll('input[name="lb-display-mode"]'));
 const status=document.getElementById('displayModeStatus');
 function read(){
  try{return document.cookie.split(';').some(item=>item.trim()===key+'=luxury')?'luxury':'standard';}catch{return 'standard';}
 }
 function apply(mode){
  root.dataset.lbDisplay=mode==='luxury'?'luxury':'standard';
  for(const radio of radios)radio.checked=radio.value===root.dataset.lbDisplay;
 }
 function save(mode){
  try{
   const path=new URL('./',location.href).pathname;
   document.cookie=key+'='+mode+'; Max-Age=31536000; Path='+path+'; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
   return read()===mode;
  }catch{return false;}
 }
 apply(read());
 trigger.addEventListener('click',()=>{
  status.textContent='';
  if(!dialog.open)dialog.showModal();
 });
 for(const radio of radios)radio.addEventListener('change',()=>{
  if(!radio.checked)return;
  apply(radio.value);
  const saved=save(radio.value);
  status.textContent=(radio.value==='luxury'?'豪華モードに切り替えました。':'通常モードに切り替えました。')+(saved?'':' このブラウザでは設定を保存できないため、今回の表示にのみ適用します。');
 });
 window.addEventListener('pageshow',event=>{if(event.persisted)apply(read());});
})();

/* Local GPU-friendly starfield: one canvas, capped device scale and frame rate.
   No animation loop or pointer listener is active in standard mode. */
(()=>{
 'use strict';
 const root=document.documentElement,body=document.body;
 const panel=document.getElementById('linksPanel')||document.getElementById('finderWindow');
 const list=document.getElementById('list');
 if(!panel)return;
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const fine=matchMedia('(hover: hover) and (pointer: fine)');
 let canvas=null,ctx=null,stars=[],w=0,h=0,scale=1,frame=0,last=0,start=0,tiltFrame=0,activeCard=null,point=null,active=false;
 function wanted(){return root.dataset.lbDisplay==='luxury'&&!body.classList.contains('night-mode')&&!body.classList.contains('auth-locked')&&!panel.classList.contains('hidden')&&!panel.hidden;}
 function create(){
  if(canvas)return;
  canvas=document.createElement('canvas');canvas.id='lbUltraCanvas';canvas.setAttribute('aria-hidden','true');
  try{ctx=canvas.getContext('2d',{alpha:true});}catch{}
  if(!ctx){canvas=null;return;}
  body.prepend(canvas);
 }
 function resize(){
  if(!active||!ctx)return;
  w=Math.max(1,innerWidth);h=Math.max(1,innerHeight);scale=Math.min(devicePixelRatio||1,1.5,1800/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));ctx.setTransform(scale,0,0,scale,0,0);
  stars=Array.from({length:w<761?48:105},()=>({x:Math.random(),y:Math.random(),r:.5+Math.random()*1.35,s:.35+Math.random()*.65,phase:Math.random()*Math.PI*2}));
  draw(performance.now());
 }
 function draw(now){
  if(!ctx)return;
  const t=motion.matches?0:(now-start)/1000;
  ctx.clearRect(0,0,w,h);
  // Soft moving light fields. The background remains visible through glass surfaces.
  const nebulae=[[.18,.19,.52,'100,125,255',.23],[.83,.29,.46,'185,94,255',.17],[.64,.86,.49,'46,236,219',.19]];
  for(let i=0;i<nebulae.length;i++){
   const [x,y,rgbSize,rgb,alpha]=nebulae[i];
   const cx=(x+Math.sin(t*.12+i*2)*.1)*w,cy=(y+Math.cos(t*.1+i)*.09)*h;
   const g=ctx.createRadialGradient(cx,cy,0,cx,cy,Math.max(w,h)*rgbSize);
   g.addColorStop(0,'rgba('+rgb+','+alpha+')');g.addColorStop(1,'rgba('+rgb+',0)');ctx.fillStyle=g;ctx.fillRect(0,0,w,h);
  }
  for(const star of stars){
   const x=((star.x+t*.002*star.s)%1)*w,y=((star.y-t*.001*star.s)%1+1)%1*h;
   const opacity=.22+.58*(.5+.5*Math.sin(star.phase+t*.85*star.s));
   ctx.fillStyle='rgba(208,232,255,'+opacity+')';ctx.beginPath();ctx.arc(x,y,star.r,0,Math.PI*2);ctx.fill();
   if(star.r>1.6){ctx.fillStyle='rgba(166,211,255,'+(opacity*.25)+')';ctx.beginPath();ctx.arc(x,y,star.r*2.6,0,Math.PI*2);ctx.fill();}
  }
 }
 function loop(now){
  frame=0;if(!active||document.hidden||motion.matches)return;
  if(now-last>=1000/30){last=now;draw(now);}
  frame=requestAnimationFrame(loop);
 }
 function stop(){if(frame)cancelAnimationFrame(frame);frame=0;}
 function startLoop(){stop();if(!active||!ctx||document.hidden)return;draw(performance.now());if(!motion.matches)frame=requestAnimationFrame(loop);}
 function resetTilt(){
  if(tiltFrame)cancelAnimationFrame(tiltFrame);tiltFrame=0;point=null;
  if(activeCard){activeCard.style.removeProperty('--lb-tilt-x');activeCard.style.removeProperty('--lb-tilt-y');activeCard=null;}
 }
 function move(event){
  if(!active||motion.matches||!fine.matches||event.pointerType==='touch')return;
  const card=event.target.closest?.('.lc-link-card,.folder-card');
  if(!card||!list.contains(card)){resetTilt();return;}
  if(card!==activeCard){resetTilt();activeCard=card;}
  point={x:event.clientX,y:event.clientY};
  if(!tiltFrame)tiltFrame=requestAnimationFrame(()=>{
   tiltFrame=0;if(!activeCard||!point)return;
   const r=activeCard.getBoundingClientRect();if(!r.width||!r.height)return;
   const clamp=n=>Math.max(-1,Math.min(1,n));
   activeCard.style.setProperty('--lb-tilt-x',(-clamp((point.y-r.top)/r.height*2-1)*6).toFixed(2)+'deg');
   activeCard.style.setProperty('--lb-tilt-y',(clamp((point.x-r.left)/r.width*2-1)*7).toFixed(2)+'deg');
  });
 }
 function update(){
  const next=wanted();
  if(next!==active){
   active=next;body.classList.toggle('lb-ultra-active',active);
   if(active){
    create();start=performance.now();resize();
    list?.addEventListener('pointermove',move,{passive:true});list?.addEventListener('pointerleave',resetTilt);
    window.addEventListener('resize',resize,{passive:true});
   }else{
    stop();resetTilt();list?.removeEventListener('pointermove',move);list?.removeEventListener('pointerleave',resetTilt);
    window.removeEventListener('resize',resize);
    if(canvas){canvas.remove();canvas=null;ctx=null;stars=[];}
   }
  }
  if(active){if(motion.matches)resetTilt();startLoop();}
 }
 const observer=new MutationObserver(update);
 observer.observe(root,{attributes:true,attributeFilter:['data-lb-display']});
 observer.observe(body,{attributes:true,attributeFilter:['class']});
 observer.observe(panel,{attributes:true,attributeFilter:['class','hidden']});
 document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();resetTilt();}else update();});
 if(motion.addEventListener)motion.addEventListener('change',update);else motion.addListener?.(update);
 if(fine.addEventListener)fine.addEventListener('change',resetTilt);else fine.addListener?.(resetTilt);
 update();
})();
