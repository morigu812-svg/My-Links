/* Presentation preference only; no account/session data is accessed. */
(()=>{
 'use strict';
 const key='linkBaseDisplayModeV1';
 const root=document.documentElement;
 const dialog=document.getElementById('displayModeDialog');
 const trigger=document.getElementById('displayModeSettings');
 const radios=Array.from(dialog?.querySelectorAll('input[name="lb-display-mode"]')||[]);
 const status=document.getElementById('displayModeStatus');
 const wallpapers=[{"id":"ocean","name":"オーシャン"},{"id":"aurora","name":"オーロラ"},{"id":"amethyst","name":"アメジスト"},{"id":"sunset","name":"サンセット"},{"id":"forest","name":"フォレスト"},{"id":"ice","name":"アイスブルー"},{"id":"rose","name":"ローズ"},{"id":"midnight","name":"ミッドナイト"},{"id":"lagoon","name":"ラグーン"},{"id":"dune","name":"デューン"}];
 const wallKey='linkBaseWallpaperV1';
 const wallSettings=document.getElementById('lbWallpaperSettings');
 const wallGrid=document.getElementById('lbWallpaperChoices');
 function getWallpaper(){try{const id=document.cookie.split(';').map(s=>s.trim()).find(s=>s.startsWith(wallKey+'='))?.split('=')[1];return wallpapers.some(w=>w.id===id)?id:'ocean';}catch{return 'ocean';}}
 function setWallpaper(id, persist=false){if(!wallpapers.some(w=>w.id===id))return;root.dataset.lbWallpaper=id;for(const radio of wallGrid?.querySelectorAll('input')||[])radio.checked=radio.value===id;if(persist){try{document.cookie=wallKey+'='+id+'; Max-Age=31536000; Path='+new URL('./',location.href).pathname+'; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');}catch{}status.textContent=getWallpaper()===id?'壁紙を変更しました。':'壁紙を変更しました（保存できないため今回のみ）。';}}
 if(wallGrid)for(const wall of wallpapers){const label=document.createElement('label');label.className='lb-wallpaper-choice';const input=document.createElement('input');input.type='radio';input.name='lb-wallpaper';input.value=wall.id;const swatch=document.createElement('span');swatch.className='lb-wallpaper-swatch';swatch.dataset.wallpaper=wall.id;swatch.setAttribute('aria-hidden','true');const name=document.createElement('span');name.className='lb-wallpaper-name';name.textContent=wall.name;label.append(input,swatch,name);wallGrid.append(label);input.addEventListener('change',()=>{if(input.checked)setWallpaper(wall.id,true);});}
 setWallpaper(getWallpaper());
 function read(){
  try{return document.cookie.split(';').some(item=>item.trim()===key+'=luxury')?'luxury':'standard';}catch{return 'standard';}
 }
 function apply(mode){
  root.dataset.lbDisplay=mode==='luxury'?'luxury':'standard';
  for(const radio of radios)radio.checked=radio.value===root.dataset.lbDisplay;
  if(wallSettings)wallSettings.disabled=root.dataset.lbDisplay!=='luxury';
 }
 function save(mode){
  try{
   const path=new URL('./',location.href).pathname;
   document.cookie=key+'='+mode+'; Max-Age=31536000; Path='+path+'; SameSite=Lax'+(location.protocol==='https:'?'; Secure':'');
   return read()===mode;
  }catch{return false;}
 }
 apply(read());
 trigger?.addEventListener('click',()=>{
  status.textContent='';
  if(!dialog.open)dialog.showModal();
 });
 for(const radio of radios)radio.addEventListener('change',()=>{
  if(!radio.checked)return;
  apply(radio.value);
  const saved=save(radio.value);
  status.textContent=(radio.value==='luxury'?'豪華モードに切り替えました。':'通常モードに切り替えました。')+(saved?'':' このブラウザでは設定を保存できないため、今回の表示にのみ適用します。');
 });
 window.addEventListener('pageshow',event=>{if(event.persisted){apply(read());setWallpaper(getWallpaper());}});
})();


/* Reflective highlight follows the pointer on controls only, without a perpetual render loop. */
(()=>{
 'use strict';
 const root=document.documentElement,body=document.body;
 const panel=document.getElementById('linksPanel')||document.getElementById('finderWindow')||(body.classList.contains('lb-memo-page')?body:null);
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


/* Elastic feedback: real damped spring sampled as keyframes, only on active controls. */
(()=>{
 'use strict';
 const root=document.documentElement,body=document.body;
 const motion=matchMedia('(prefers-reduced-motion: reduce)');
 const controls='button,a.btn,a.button,.side-item,.folder-card,summary,input[type=button],input[type=submit],[role=button]';
 const excluded='.traffic-lights *, .log-dashboard-bar,.resize-handle,.lc-description-toggle,.staff-message-more,.lb-wallpaper-choice *,[disabled],[aria-disabled=true]';
 const animations=new Map();
 let active=false,pressed=null,keyboard=null;
 function target(e){const el=e.target.closest?.(controls);return el&&!el.matches(excluded)&&!el.closest('[inert]')&&el.closest('#finderWindow,#linksPanel,#chatOverlay,#staffChatOverlay,.visitor-dm,dialog,.mobile-menu-toggle,#visitorPageShortcut,.lb-memo-page,.staff-message-actions,#lc-page-guide-dialog,#lc-share-dialog')?el:null;}
 function stop(el){const old=animations.get(el);if(old){animations.delete(el);old.cancel();}}
 function play(el,frames,options){stop(el);if(!el?.animate)return;const a=el.animate(frames,options);animations.set(el,a);a.onfinish=()=>{if(animations.get(el)===a){animations.delete(el);a.cancel();}};}
 function press(el){const r=el.getBoundingClientRect();const compact=r.width/Math.max(r.height,1)<1.65;const x=compact?.89:.955,y=compact?.89:.86;play(el,[{scale:'1',filter:'brightness(1)'},{scale:x+' '+y,filter:'brightness(1.10)'}],{duration:130,easing:'cubic-bezier(.2,.8,.2,1)',fill:'forwards'});const a=animations.get(el);if(a)a.onfinish=null;return {el,x,y};}
 function release(item){if(!item)return;const {el,x,y}=item;if(!active||!el.isConnected){stop(el);return;}const current=getComputedStyle(el).scale.split(' ').map(Number);const sx=Number.isFinite(current[0])?current[0]:x,sy=Number.isFinite(current[1])?current[1]:sx;const quick=Math.abs(1-sy)<Math.abs(1-y)*.7;const startX=quick?x:sx,startY=quick?y:sy;const lead=quick?.09:0;const frames=Array.from({length:49},(_,i)=>{const t=i/48;const decay=Math.exp(-3.8*t),wave=Math.cos(2*Math.PI*2.2*t);return {offset:lead+(1-lead)*t,scale:i===48?'1':(1+(startX-1)*decay*wave).toFixed(4)+' '+(1+(startY-1)*decay*wave).toFixed(4),filter:'brightness('+(1+.08*decay)+')'};});if(quick)frames.unshift({offset:0,scale:sx+' '+sy,filter:'brightness(1)'});frames[frames.length-1].filter='brightness(1)';play(el,frames,{duration:960,easing:'linear',fill:'none'});}
 function cancel(){if(pressed)stop(pressed.el);if(keyboard)stop(keyboard.el);pressed=null;keyboard=null;}
 function down(e){if(!active||!e.isPrimary||e.button!==0)return;const el=target(e);if(!el)return;if(pressed)stop(pressed.el);pressed={...press(el),id:e.pointerId,px:e.clientX,py:e.clientY,type:e.pointerType};}
 function move(e){if(pressed&&e.pointerId===pressed.id&&pressed.type!=='mouse'&&Math.hypot(e.clientX-pressed.px,e.clientY-pressed.py)>12){stop(pressed.el);pressed=null;}}
 function up(e){if(pressed&&e.pointerId===pressed.id){const item=pressed;pressed=null;release(item);}}
 function cancelPointer(e){if(pressed&&e.pointerId===pressed.id){stop(pressed.el);pressed=null;}}
 function keyDown(e){if(e.repeat||![' ','Enter'].includes(e.key))return;const el=target(e);if(el){if(keyboard)stop(keyboard.el);keyboard=press(el);}}
 function keyUp(e){if(keyboard&&[' ','Enter'].includes(e.key)){const item=keyboard;keyboard=null;release(item);}}
 const events=[['pointerdown',down],['pointermove',move],['pointerup',up],['pointercancel',cancelPointer],['keydown',keyDown],['keyup',keyUp]];
 function sync(){const next=root.dataset.lbDisplay==='luxury'&&body.classList.contains('lb-glass-active')&&!motion.matches;if(next===active)return;active=next;for(const [name,fn] of events){if(active)document.addEventListener(name,fn,{capture:true,passive:true});else document.removeEventListener(name,fn,true);}if(!active){cancel();for(const el of animations.keys())stop(el);}}
 new MutationObserver(sync).observe(body,{attributes:true,attributeFilter:['class']});
 new MutationObserver(sync).observe(root,{attributes:true,attributeFilter:['data-lb-display']});
 if(motion.addEventListener)motion.addEventListener('change',sync);else motion.addListener?.(sync);
 window.addEventListener('blur',cancel);
 document.addEventListener('visibilitychange',()=>{if(document.hidden){cancel();for(const el of animations.keys())stop(el);}});
 sync();
})();
