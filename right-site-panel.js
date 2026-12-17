(() => {
 'use strict';
 const root=document.getElementById('linksPanel')||document.getElementById('finderWindow');
 const panel=document.getElementById('lbRightSitePanel');
 const toggle=document.getElementById('lbRightSiteToggle');
 const host=document.getElementById('lbRightSiteFrameHost');
 const reload=document.getElementById('lbRightSiteReload');
 if(!root||!panel||!toggle||!host)return;
 const layout=root.querySelector('.finder-layout');
 if(!layout)return;
 const wide=window.matchMedia('(min-width:761px)');
 const url=panel.dataset.siteUrl;
 if(url!=="https://script.google.com/macros/s/AKfycbwtumg4suF9CifsEX_KpxaHX1CjPoAEBH8Rf7OZSDitE52NNZOGw6-MdiH-zKK3Kcsd/exec")return;
 const authGate=document.getElementById('authGate');
 const music=document.getElementById('visitorMusicTab')||document.getElementById('sidebarMusicFolder');
 const notice=document.getElementById('lbRightSiteMusicNotice');
 let frame=null,opened=false,noticeTimer=0;
 function available(){
  if(root.hidden||root.inert||root.classList.contains('hidden')||document.body.classList.contains('auth-locked'))return false;
  return !authGate||authGate.classList.contains('is-hidden');
 }
 function place(){
  const parent=wide.matches?layout:document.body;
  if(panel.parentElement!==parent)parent.append(panel);
  if(toggle.parentElement!==parent)parent.append(toggle);
  layout.classList.toggle('lb-right-site-open',opened&&wide.matches);
 }
 function removeFrame(){
  if(frame){frame.remove();frame=null;}
  panel.classList.remove('lb-right-site-background');
 }
 function loadFrame(){
  if(frame||!opened||!available())return;
  frame=document.createElement('iframe');
  frame.title='右サイドバーのサイト';
  frame.referrerPolicy='no-referrer';
  // Delegate standard media permissions; the embedded player still obeys browser policy.
  frame.setAttribute('allow','autoplay; picture-in-picture');
  frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms allow-popups allow-downloads');
  frame.src=url;
  host.append(frame);
 }
 function setOpen(value,focus=true){
  if(value&&!available())return;
  if(opened===value)return;
  opened=value;
  panel.hidden=!value;
  panel.inert=!value;
  panel.classList.toggle('lb-right-site-background',!value&&!!frame);
  toggle.setAttribute('aria-expanded',String(value));
  toggle.setAttribute('aria-label',value?'右サイドバーを閉じる':'右サイドバーを開く');
  toggle.title=value?'右サイドバーを閉じる':'右サイドバーを開く';
  place();
  window.LinkBaseRightSidebarUsage?.setOpen(value);
  document.dispatchEvent(new Event('lb:navigation-change'));
  if(value){loadFrame();if(focus)toggle.focus({preventScroll:true});}
  else{if(notice){notice.hidden=true;window.clearTimeout(noticeTimer);}if(focus&&available())toggle.focus({preventScroll:true});}
 }
 window.LinkBaseRightPaneNavigation={setOpen:value=>setOpen(!!value,false)};
 function syncAuth(){
  if(!available()){
   setOpen(false,false);
   removeFrame();
  }
  const ready=available();
  if(toggle.hidden===ready)toggle.hidden=!ready;
  if(reload&&reload.disabled===ready)reload.disabled=!ready;
 }
 toggle.addEventListener('click',()=>setOpen(!opened));
 // Explicitly restart only the cross-origin embed. Its internal navigation is
 // inaccessible, so navigate to its configured entry URL instead of the host page.
 reload?.addEventListener('click',()=>{
  if(!available())return;
  if(!frame){setOpen(true,false);return;}
  frame.src=url;
 });
 music?.addEventListener('click',()=>{
  if(!available())return;
  setOpen(true);
  if(notice){window.clearTimeout(noticeTimer);notice.hidden=false;noticeTimer=window.setTimeout(()=>{notice.hidden=true;},4500);}
 });
 document.addEventListener('keydown',event=>{
  if(opened&&event.key==='Escape'&&!event.defaultPrevented&&(panel.contains(document.activeElement)||document.activeElement===toggle)){
   event.preventDefault();setOpen(false);
  }
 });
 // Crossing the desktop/mobile breakpoint reparents the panel, which reloads iframes.
 // Only this layout change, logout or leaving the page tears down the retained frame.
 // The toolbar refresh intentionally navigates it without changing the pane state.
 function responsive(){
  removeFrame();
  if(opened)setOpen(false,false);
  place();
 }
 if(wide.addEventListener)wide.addEventListener('change',responsive);
 else wide.addListener(responsive);
 const observer=new MutationObserver(syncAuth);
 observer.observe(root,{attributes:true,attributeFilter:['class','hidden','inert']});
 observer.observe(document.body,{attributes:true,attributeFilter:['class']});
 if(authGate)observer.observe(authGate,{attributes:true,attributeFilter:['class','hidden']});
 // A cached page is not a logout: preserve the player for a later return.
 window.addEventListener('pagehide',event=>{if(event?.persisted)return;setOpen(false,false);removeFrame();});
 window.addEventListener('pageshow',syncAuth);
 panel.inert=true;
 place();syncAuth();
})();
