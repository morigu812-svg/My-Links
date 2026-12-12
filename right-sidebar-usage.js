(() => {
 'use strict';
 const DAY=86400000,JST=32400000,CHECKPOINT=60000;
 const dateKey=ms=>new Date(ms+JST).toISOString().slice(0,10);
 const midnight=date=>Date.parse(date+'T00:00:00+09:00');
 function create({getToken,send,now=()=>Date.now(),clock=()=>performance.now(),uuid=()=>crypto.randomUUID(),doc=document,win=window}){
  let opened=false,away=false,started=null,timer=null,retry=null,state=null;
  const current=()=>getToken()||'';
  function prune(s){
   const oldest=dateKey(now()-2*DAY);
   for(const day of s.records.keys())if(day<oldest)s.records.delete(day);
  }
  function sample(){
   if(!started)return;
   const previous=started;started=null;
   const elapsed=Math.max(0,Math.min(2*CHECKPOINT,clock()-previous.mono));
   if(!Number.isFinite(elapsed)||!elapsed)return;
   let t=previous.wall,end=t+elapsed;
   while(t<end){
    const day=dateKey(t),next=Math.min(end,midnight(day)+DAY);
    if(next<=t)break;
    const row=previous.state.records.get(day)||{id:uuid(),date:day,ms:0,acked:0};
    row.ms=Math.min(DAY,row.ms+next-t);previous.state.records.set(day,row);
    t=next;
   }
  }
  function dirty(s){return Array.from(s.records.values()).filter(r=>Math.floor(r.ms)-r.acked>=1000);}
  function stopRetry(){if(retry!==null){win.clearTimeout(retry);retry=null;}}
  function retryLater(s){
   if(s!==state||s.token!==current()||away||doc.hidden||!dirty(s).length||retry!==null)return;
   retry=win.setTimeout(()=>{retry=null;sync(true);},CHECKPOINT);
  }
  function flush(s){
   if(!s||!s.token)return Promise.resolve();
   prune(s);
   if(s.busy){s.again=true;return s.busy;}
   const batch=dirty(s).map(r=>({id:r.id,date:r.date,ms:Math.floor(r.ms),perVisitor:true})).slice(0,3);
   if(!batch.length)return Promise.resolve();
   if(s===state)stopRetry();
   const active=s;
   let ok=false;
   s.busy=Promise.resolve().then(()=>send(batch,active.token)).then(result=>{
    if(!result?.ok)throw Error('record not acknowledged');
    for(const item of batch){const row=active.records.get(item.date);if(row?.id===item.id)row.acked=Math.max(row.acked,item.ms);}
    ok=true;
   }).catch(()=>{}).finally(()=>{
    active.busy=null;
    const again=active.again;active.again=false;
    if(active!==state||active.token!==current())return;
    if(ok&&again&&dirty(active).length)void flush(active);
    else if(!ok)retryLater(active);
   });
   return s.busy;
  }
  function sync(save=false){
   sample();
   const token=current();
   if((state?.token||'')!==token){
    const old=state;stopRetry();
    state=token?{token,records:new Map(),busy:null,again:false}:null;
    if(old)void flush(old);
   }
   const active=!!(state&&opened&&!doc.hidden&&!away);
   if(active){
    started={wall:now(),mono:clock(),state};
    if(timer===null)timer=win.setInterval(()=>sync(true),CHECKPOINT);
   }else if(timer!==null){win.clearInterval(timer);timer=null;}
   if(save&&state)void flush(state);
  }
  function setOpen(value){opened=!!value;sync(!opened);}
  doc.addEventListener('visibilitychange',()=>{if(doc.hidden)stopRetry();sync(true);});
  win.addEventListener('pagehide',()=>{away=true;stopRetry();sync(true);});
  win.addEventListener('pageshow',()=>{away=false;sync(true);});
  win.addEventListener('online',()=>sync(true));
  return {setOpen,flush(){sync(false);return flush(state);}};
 }
 window.createRightSidebarUsage=create;
 window.setupRightSidebarUsage=options=>{
  if(window.LinkBaseRightSidebarUsage)return window.LinkBaseRightSidebarUsage;
  const tracker=create(options);
  window.LinkBaseRightSidebarUsage=tracker;
  const panel=document.getElementById('lbRightSitePanel');
  if(panel&&!panel.hidden)tracker.setOpen(true);
  return tracker;
 };
})();
