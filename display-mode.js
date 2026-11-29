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


/* Reflective highlight follows the pointer on controls only, without a perpetual render loop. */
(()=>{
 'use strict';
 const root=document.documentElement,body=document.body;
 const panel=document.getElementById('linksPanel')||document.getElementById('finderWindow');
 if(!panel)return;
 const fine=matchMedia('(hover: hover) and (pointer: fine)');
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 let active=false,current=null,point=null,frame=0;
 const selector='.toolbar-search,.toolbar-tools button,.lb-music-player,.chat-head,.log-dashboard-rank-more,.lc-link-actions button,.folder-toolbar button,.finder-content button.btn,.mobile-menu-toggle,.mobile-menu-close,#visitorPageShortcut';
 function clear(){if(frame)cancelAnimationFrame(frame);frame=0;point=null;if(current){current.style.removeProperty('--lg-x');current.style.removeProperty('--lg-y');current=null;}}
 function move(e){
  if(!active||!fine.matches||motion.matches||e.pointerType==='touch')return;
  const next=e.target.closest?.(selector);
  if(!next){clear();return;}
  if(next!==current){clear();current=next;}
  point={x:e.clientX,y:e.clientY};
  if(!frame)frame=requestAnimationFrame(()=>{
   frame=0;if(!current||!point)return;
   const r=current.getBoundingClientRect();if(!r.width||!r.height)return;
   const clamp=n=>Math.max(0,Math.min(100,n));
   current.style.setProperty('--lg-x',clamp((point.x-r.left)/r.width*100)+'%');
   current.style.setProperty('--lg-y',clamp((point.y-r.top)/r.height*100)+'%');
  });
 }
 function sync(){
  const next=root.dataset.lbDisplay==='luxury'&&!body.classList.contains('night-mode')&&!body.classList.contains('auth-locked')&&!panel.classList.contains('hidden')&&!panel.hidden;
  if(next===active)return;
  active=next;body.classList.toggle('lb-glass-active',active);
  if(active){document.addEventListener('pointermove',move,{passive:true});document.documentElement.addEventListener('pointerleave',clear);}
  else{document.removeEventListener('pointermove',move);document.documentElement.removeEventListener('pointerleave',clear);clear();}
 }
 const observer=new MutationObserver(sync);
 observer.observe(root,{attributes:true,attributeFilter:['data-lb-display']});
 observer.observe(body,{attributes:true,attributeFilter:['class']});
 observer.observe(panel,{attributes:true,attributeFilter:['class','hidden']});
 document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();});
 if(motion.addEventListener)motion.addEventListener('change',clear);else motion.addListener?.(clear);
 if(fine.addEventListener)fine.addEventListener('change',clear);else fine.addListener?.(clear);
 sync();
})();
