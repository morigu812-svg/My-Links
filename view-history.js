/* Session-local history of actual screen transitions, not data changes. */
(()=>{'use strict';
const visible=el=>!!el&&!el.hidden&&el.getClientRects().length>0&&getComputedStyle(el).visibility!=='hidden';
const button=(label,cls)=>{const b=document.createElement('button');b.type='button';b.className=cls;b.textContent=label;return b;};
window.setupLinkBaseViewHistory=({root,read,restore,getSession,getRoute,canLeave=()=>true,historyKey=null})=>{
 if(!root||root.dataset.lbHistoryReady)return;root.dataset.lbHistoryReady='1';
 const bar=root.querySelector('.finder-toolbar .traffic-lights');if(!bar)return;
 const back=button('←','lb-history-arrow'),forward=button('→','lb-history-arrow');
 bar.classList.add('lb-view-navigation');
 for(const [b,label] of [[back,'前の画面に戻る'],[forward,'次の画面に進む']]){b.title=label;b.setAttribute('aria-label',label);bar.append(b);}
 // Keep the original red, yellow and green window controls next to navigation.
 for(const node of [...bar.children])if(node!==back&&node!==forward&&node.tagName==='SPAN')node.hidden=false;
 let session='',entries=[],index=-1,restoring=false,frame=0,scrollFrame=0,epoch=0;
 const selectors=['.finder-content','.sidebar','.workspace','.click-log-panel','.click-log-table-wrap','.chat-messages','.chat-table-wrap','.staff-message-scroll','.visitor-dm-thread','.visitor-dm-list','.admin-settings-page','.lb-visitor-main-panel','.official-panel','.filter-access-panel','.memo-overlay'];
 const panelSelector='.admin-settings-page,.lb-visitor-main-panel,.chat-main-panel,.chat-overlay,.official-panel,.click-log-panel,.filter-access-panel,.memo-overlay,.visitor-dm-main';
 const current=()=>getRoute()||'list';
 const key=(route,state)=>JSON.stringify(historyKey?historyKey(route,state):[route,route==='list'?state.view:null,route==='list'?state.category:null,route==='list'?Boolean(state.query?.trim()):null,route==='sideStaffChat'?state.staffRoom:null,route==='sideVisitorPersonalChat'?state.dmTarget:null,route==='downtimeDetail'?state.downtimeTarget:null,route==='sideVisitorDirectory'?state.directoryPage:null,route==='sideVisitorDirectory'?Boolean(state.directoryQuery?.trim()):null,route==='sideVisitorDirectory'?state.directoryMode:null,!!state.rightOpen]);
 function getScroll(){
   const out=[];const doc=document.scrollingElement;if(doc)out.push({selector:'document',n:0,x:doc.scrollLeft,y:doc.scrollTop});
   for(const selector of selectors)document.querySelectorAll(selector).forEach((el,n)=>{if(visible(el))out.push({selector,n,id:el.id||'',x:el.scrollLeft,y:el.scrollTop});});
   return out;
 }
 function snapshot(){const route=current(),state=read(route);return {route,state,key:key(route,state),scroll:getScroll()};}
 function setScroll(saved){for(const item of saved||[]){const el=item.selector==='document'?document.scrollingElement:item.id?document.getElementById(item.id):document.querySelectorAll(item.selector)[item.n];if(visible(el)||el===document.scrollingElement){el.scrollLeft=item.x;el.scrollTop=item.y;}}}
 function paint(){const b=restoring||!session||(index<=0&&(current()==='audit'||current()==='list'&&!entries[index]?.state?.category&&!entries[index]?.state?.query&&!entries[index]?.state?.rightOpen)),f=restoring||!session||index>=entries.length-1;if(back.disabled!==b)back.disabled=b;if(forward.disabled!==f)forward.disabled=f;document.querySelectorAll('.lb-screen-back').forEach(button=>{const d=restoring||!session;if(button.disabled!==d)button.disabled=d;});}
 function sync(){const next=getSession()||'';if(next!==session){session=next;entries=[];index=-1;epoch++;restoring=false;}if(session&&index<0){entries=[snapshot()];index=0;}paint();}
 function remember(){sync();if(!session||restoring)return;const next=snapshot();if(entries[index]?.key===next.key)entries[index]=next;}
 function record(){
   sync();if(!session||restoring)return;const next=snapshot();
   if(entries[index]?.key===next.key){entries[index]=next;return;}
   entries.splice(index+1);entries.push(next);if(entries.length>100)entries.shift();index=entries.length-1;paint();
 }
 async function move(delta,fallback=false){
   sync();if(!session||restoring)return;
   record();const from=entries[index],next=index+delta;
   let dest=entries[next];if(!dest){if(!fallback||from.route==='audit'||(from.route==='list'&&!from.state.category&&!from.state.query&&!from.state.rightOpen))return;const state={...from.state,view:'all',category:'',query:'',rightOpen:false};dest={route:'list',state,key:key('list',state),scroll:[]};}
   const paneOnly=from.state.rightOpen!==dest.state.rightOpen&&key(from.route,{...from.state,rightOpen:dest.state.rightOpen})===dest.key;
   if(!paneOnly&&!canLeave(from.route,from.state,dest.route,dest.state))return;
   const generation=++epoch,token=session;restoring=true;paint();
   try{
     if(paneOnly)window.LinkBaseRightPaneNavigation?.setOpen(!!dest.state.rightOpen);else await restore(dest.route,dest.state);
     if(token!==getSession()||epoch!==generation)return;
     const actual=snapshot();
     if(actual.key!==dest.key)return;
     if(entries[next])index=next;else{entries.splice(index+1);entries.push(dest);index=entries.length-1;}
     setScroll(dest.scroll);
     requestAnimationFrame(()=>{if(epoch===generation&&getSession()===token)setScroll(dest.scroll);});
     for(const ms of [120,360,900,1800])setTimeout(()=>{if(epoch===generation&&getSession()===token)setScroll(dest.scroll);},ms);
   }catch(error){console.warn('[LINK BASE] navigation restore failed',error);}
   finally{if(token===session&&generation===epoch){restoring=false;paint();}}
 }
 back.onclick=()=>move(-1,true);forward.onclick=()=>move(1);
 // Native dialogs are closed through their existing cancellation controls, never by
 // bypassing mandatory acknowledgements, authentication, or in-progress saves.
 function cancelControl(dialog){
   return [...dialog.querySelectorAll('button')].find(b=>!b.classList.contains('lb-dialog-back')&&!b.hidden&&visible(b)&&[b.getAttribute('aria-label')||'',b.textContent.trim()].some(label=>/^(?:[←‹〈]\s*)?(?:閉じる|キャンセル|取り消し|取消|戻る|[^\n]{1,28}(?:に|へ)戻る)(?:\s*[×✕])?$/.test(label))&&!/submit/i.test(b.getAttribute('type')||''));
 }
 function installControls(){
   for(const panel of document.querySelectorAll(panelSelector)){
     if(!visible(panel)||panel.matches('dialog:not(.visitor-dm-main)')||panel.querySelector(':scope > .lb-screen-back'))continue;
     const b=button('← 戻る','lb-screen-back');b.onclick=()=>move(-1,true);panel.prepend(b);
   }
   for(const dialog of document.querySelectorAll('dialog[open]:not(.visitor-dm-main),[role="dialog"][aria-modal="true"]')){
     if(dialog.matches('#lc-share-dialog,#lc-page-guide-dialog,#lbVisitorTerms,#lbTermsSimulation')){dialog.querySelector(':scope > .lb-dialog-back')?.remove();continue;}
     if(!visible(dialog))continue;const target=cancelControl(dialog),existing=dialog.querySelector(':scope > .lb-dialog-back');
     if(existing){if(existing.hidden!==!target)existing.hidden=!target;if(existing.disabled!==!!target?.disabled)existing.disabled=!!target?.disabled;continue;}
     if(!target)continue;
     const b=button('← 戻る','lb-dialog-back');b.onclick=()=>{const close=cancelControl(dialog);if(close&&!close.disabled)close.click();};dialog.prepend(b);
   }
   paint();
 }
 function schedule(){if(frame)return;frame=requestAnimationFrame(()=>{frame=0;record();installControls();});}
 document.addEventListener('pointerdown',e=>{if(!restoring&&!bar.contains(e.target)&&!e.target.closest?.('.lb-screen-back,.lb-dialog-back')){epoch++;remember();}},{capture:true,passive:true});
 document.addEventListener('click',e=>{if(bar.contains(e.target)||e.target.closest?.('.lb-screen-back,.lb-dialog-back'))return;if(!restoring){remember();schedule();}},true);
 document.addEventListener('input',()=>{if(!restoring)schedule();},true);
 document.addEventListener('change',()=>{if(!restoring)schedule();},true);
 document.addEventListener('scroll',()=>{if(!scrollFrame&&!restoring)scrollFrame=requestAnimationFrame(()=>{scrollFrame=0;remember();});},{capture:true,passive:true});
 document.addEventListener('wheel',e=>{if(!bar.contains(e.target)&&!restoring)epoch++;},{passive:true,capture:true});
 document.addEventListener('keydown',e=>{if(!restoring&&!bar.contains(e.target)){epoch++;remember();schedule();}},true);
 document.addEventListener('visibilitychange',schedule);
 document.addEventListener('lb:navigation-change',schedule);
 document.addEventListener('toggle',schedule,true);
 document.addEventListener('close',schedule,true);
 document.addEventListener('click',e=>{if(restoring||!session)return;const b=e.target.closest?.('#closeChat,#closeStaffChat,#closeMemoOverlay,#downtimePeopleClose,.admin-settings-page [data-close]');if(!b||b.disabled||index<=0)return;e.preventDefault();e.stopImmediatePropagation();void move(-1,true);},true);
 const observer=new MutationObserver(records=>{
   if(records.some(r=>r.type==='attributes'?(r.target.matches?.(panelSelector+',dialog,details,.workspace,.finder-window,.sidebar .side-item,#staffTalkRoom,#staffTalkList,#lbRightSitePanel,body')||r.target.closest?.('dialog[open]')&&r.attributeName==='disabled'):(r.target.matches?.(panelSelector)&&visible(r.target)&&!r.target.querySelector(':scope > .lb-screen-back'))||[...r.addedNodes].some(n=>n.nodeType===1&&(n.matches?.(panelSelector+',dialog,[role="dialog"]')||n.querySelector?.(panelSelector+',dialog,[role="dialog"]')))))schedule();
 });
 observer.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden','open','class','aria-hidden','disabled']});
 sync();installControls();
};
})();