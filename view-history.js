/* Session-local navigation state and scroll coordinates. */
(()=>{'use strict';
window.setupLinkBaseViewHistory=({root,read,restore,getSession,panels=[]})=>{
 if(!root)return;const bar=root.querySelector('.finder-toolbar .traffic-lights');if(!bar)return;
 const back=document.createElement('button'),forward=document.createElement('button');
 bar.classList.add('lb-view-navigation');for(const [b,label,glyph] of [[back,'前の画面に戻る','←'],[forward,'次の画面に進む','→']]){b.type='button';b.textContent=glyph;b.title=label;b.setAttribute('aria-label',label);b.disabled=true;bar.append(b);}
 for(const node of [...bar.children])if(node!==back&&node!==forward)node.hidden=true;
 let session='',route='list',entries=[],index=-1,restoring=false,epoch=0;
 const selectors=['.finder-layout','.finder-content','.workspace','.click-log-panel','.click-log-table-wrap','.chat-messages','.chat-main-panel','.admin-settings-page','.lb-visitor-main-panel','.official-panel'];
 function getScroll(){
   const saved=[];const doc=document.scrollingElement;if(doc)saved.push({selector:'document',n:0,x:doc.scrollLeft,y:doc.scrollTop});
   for(const selector of selectors){const elements=root.querySelectorAll(selector);elements.forEach((el,n)=>{if(el.getClientRects().length)saved.push({selector,n,id:el.id||'',x:el.scrollLeft,y:el.scrollTop});});}
   return saved;
 }
 const snapshot=()=>({route,state:read(route),scroll:getScroll()});
 const sync=()=>{const next=getSession()||'';if(next!==session){session=next;route='list';entries=[];index=-1;epoch++;}if(session&&index<0){entries=[snapshot()];index=0;}};
 const paint=()=>{back.disabled=index<=0;forward.disabled=index<0||index>=entries.length-1;};
 function scroll(saved,reset=false){for(const item of saved){const el=item.selector==='document'?document.scrollingElement:item.id?document.getElementById(item.id):root.querySelectorAll(item.selector)[item.n];if(el&&el.isConnected){el.scrollLeft=reset?0:item.x;el.scrollTop=reset?0:item.y;}}}
 function actualRoute(){const workspace=root.querySelector('.workspace');if(workspace&&!workspace.hidden&&workspace.getClientRects().length)return 'list';if(root.querySelector('.official-panel.active'))return 'list';const selected=[...root.querySelectorAll('.sidebar button.selected')].find(b=>panels.includes(b.id));return selected?.id||route;}
 function move(delta){sync();const next=index+delta;if(!session||next<0||next>=entries.length||restoring)return;route=actualRoute();entries[index]=snapshot();index=next;const dest=entries[index];route=dest.route;restoring=true;const generation=++epoch;
 try{restore(dest.route,dest.state);scroll(dest.scroll);}finally{restoring=false;paint();}
 requestAnimationFrame(()=>{if(epoch===generation){scroll(dest.scroll);requestAnimationFrame(()=>{if(epoch===generation)scroll(dest.scroll);});}});
 // Slow panels may mount after navigation; do not override any new user interaction.
 for(const ms of [150,400,900,1800])setTimeout(()=>{if(epoch===generation&&getSession()===session)scroll(dest.scroll);},ms);
 }
 back.onclick=()=>move(-1);forward.onclick=()=>move(1);
 const cancel=event=>{if(!bar.contains(event.target))epoch++;};
 root.addEventListener('pointerdown',cancel,{passive:true});root.addEventListener('touchstart',cancel,{passive:true});root.addEventListener('wheel',cancel,{passive:true});root.addEventListener('keydown',cancel,true);
 root.addEventListener('click',event=>{
   if(restoring||event.defaultPrevented||event.isTrusted===false)return;
   const t=event.target.closest?.('[data-view],[data-open-folder],[data-folder-back],#lbResetList,.sidebar button[id]');if(!t||bar.contains(t))return;
   const nextRoute=t.matches('[data-view],[data-open-folder],[data-folder-back],#lbResetList')?'list':panels.includes(t.id)?t.id:null;if(!nextRoute)return;
   sync();if(!session)return;route=actualRoute();const previous=snapshot(),generation=++epoch;
   queueMicrotask(()=>{if(restoring||generation!==epoch||getSession()!==session)return;route=nextRoute;const next=snapshot();if(previous.route===next.route&&JSON.stringify(previous.state)===JSON.stringify(next.state))return;entries[index]=previous;entries.splice(index+1);entries.push(next);if(entries.length>100)entries.shift();index=entries.length-1;scroll(next.scroll,true);entries[index]=snapshot();paint();});
 },true);
 document.addEventListener('visibilitychange',()=>{sync();paint();});
 const observer=new MutationObserver(()=>{const next=getSession()||'';if(next!==session){sync();paint();}});observer.observe(root,{attributes:true,attributeFilter:['class','hidden','style']});
 sync();paint();
};
})();