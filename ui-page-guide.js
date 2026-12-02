/* Reversible keyboard isolation for custom guide/share overlays.
   Native dialogs retain the browser's own focus handling. */
(function(){
 const sessions=new Map();
 const selector='button:not(:disabled),a[href],input:not(:disabled),select:not(:disabled),textarea:not(:disabled),summary,[tabindex]:not([tabindex="-1"])';
 const items=overlay=>Array.from(overlay.querySelectorAll(selector)).filter(node=>node.getClientRects().length&&!node.closest('[hidden],[inert]')&&getComputedStyle(node).visibility!=='hidden');
 function close(overlay){
  const session=sessions.get(overlay);if(!session)return;
  sessions.delete(overlay);
  session.background.forEach(([node,inert])=>{node.inert=inert;});
  if(session.addedTabindex)session.dialog.removeAttribute('tabindex');
  if(session.trigger?.isConnected&&!session.trigger.closest('[inert]')&&session.trigger.getClientRects().length)session.trigger.focus();
  else document.querySelector('.mobile-menu-toggle:not([hidden])')?.focus();
 }
 function open(overlay,trigger){
  if(sessions.has(overlay))return;
  window.dispatchEvent(new Event('linkbase-close-mobile-menu'));
  const dialog=overlay.querySelector('[role="dialog"]')||overlay;
  const background=[];
  for(let branch=overlay;branch.parentElement&&branch!==document.body;branch=branch.parentElement){
   for(const sibling of branch.parentElement.children){
    if(sibling===branch||sibling.matches('script,style,link'))continue;
    background.push([sibling,sibling.inert]);sibling.inert=true;
   }
  }
  const addedTabindex=!dialog.hasAttribute('tabindex');if(addedTabindex)dialog.tabIndex=-1;
  sessions.set(overlay,{background,dialog,addedTabindex,trigger:trigger||document.activeElement});
 }
 document.addEventListener('keydown',event=>{
  const overlay=Array.from(sessions.keys()).at(-1);if(!overlay||event.key!=='Tab')return;
  const list=items(overlay),first=list[0],last=list.at(-1);
  if(!first){event.preventDefault();sessions.get(overlay).dialog.focus();return;}
  if(!overlay.contains(document.activeElement)){event.preventDefault();(event.shiftKey?last:first).focus();}
  else if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
 });
 window.LinkBaseModalFocus={open,close};
})();

(function(){
 const trigger=document.getElementById('sidePageGuide');
 const overlay=document.getElementById('lc-page-guide-overlay');
 const close=document.getElementById('lc-page-guide-close');
 if(!trigger||!overlay||!close||trigger.dataset.bound)return;
 trigger.dataset.bound='1';
 function open(){overlay.classList.add('is-open');overlay.setAttribute('aria-hidden','false');window.LinkBaseModalFocus.open(overlay,trigger);close.focus()}
 function shut(){window.LinkBaseModalFocus.close(overlay);overlay.classList.remove('is-open');overlay.setAttribute('aria-hidden','true');trigger.focus()}
 trigger.addEventListener('click',open);
 close.addEventListener('click',shut);
 overlay.addEventListener('click',e=>{if(e.target===overlay)shut()});
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&overlay.classList.contains('is-open'))shut()});
})();
