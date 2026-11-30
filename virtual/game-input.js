(()=>{'use strict';
 const active=()=>!!document.body&&['walking','racing','in-game'].some(c=>document.body.classList.contains(c));
 const editable=e=>e.target?.closest?.('input,textarea,select,[contenteditable="true"]')||e.composedPath?.().some(node=>node?.id==='lb-original-host'||node?.hasAttribute?.('data-lb-ranking'));
 const gameKeys=new Set([' ','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','W','A','S','D','Shift','Escape','p','P','r','R']);
 document.addEventListener('keydown',e=>{
  if(!active()||editable(e)||e.isComposing||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.target?.closest?.('button,a[href],summary')&&[' ','Enter'].includes(e.key))return;
  if(gameKeys.has(e.key))e.preventDefault();
 },true);
 for(const type of ['dblclick','selectstart','contextmenu','dragstart','gesturestart','gesturechange','gestureend'])document.addEventListener(type,e=>{if(active()&&!editable(e))e.preventDefault();},{capture:true,passive:false});
 document.addEventListener('wheel',e=>{if(active()&&(e.ctrlKey||e.metaKey))e.preventDefault();},{passive:false});
 const style=document.createElement('style');style.textContent='body.walking,body.walking *,body.racing,body.racing *,body.in-game,body.in-game *{-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}body.walking input,body.walking textarea,body.racing input,body.racing textarea,body.in-game input,body.in-game textarea{-webkit-user-select:text;user-select:text}';document.head.append(style);
})();
