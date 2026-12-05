
/* Keep the static games in step with visitor downtime. Server-side APIs enforce it independently. */
(()=>{'use strict';
 const scriptURL=new URL(document.currentScript.src);
 const root=new URL('../',scriptURL);
 const gamesPath=new URL('arcade/games/',scriptURL).pathname;
 const miniGamePage=location.pathname.startsWith(gamesPath)&&/^(?:board-games|suika|garden-gnome|pacman|floppy2048|floppy-bird|tetris|block-blast|2048)\/index\.html$/.test(location.pathname.slice(gamesPath.length));
 let browser='',token='',visitorToken='';
 try{
   browser=localStorage.getItem('linkCoreNoticeBrowserIdV1')||'';
   token=sessionStorage.getItem('linkCoreAdminToken')||'';
   const session=JSON.parse(sessionStorage.getItem('linkCoreVisitorSessionV1')||'null');
   if(!token)token=session?.token||'';
   if(session?.browserId===browser&&session.expiresAt>Date.now()&&typeof session.token==='string')visitorToken=session.token;
 }catch{}
 if(!/^[A-Za-z0-9_-]{8,100}$/.test(browser))return;
 const frame=document.createElement('iframe');frame.hidden=true;frame.setAttribute('aria-hidden','true');frame.src='https://script.google.com/macros/s/AKfycbwr6gUhjgC_zcazwXqDKOqHqiWt1t-NOjrz3IiOjP-NVaXvAJpKOKQ8Ez6It1qKvkxzFw/exec?mode=bridge';document.documentElement.append(frame);
 let bridgeWindow=null,origin='',pending='',sent=0,launchRequest='',launchTracked=false;
 function request(method,id,args){
   bridgeWindow.postMessage({type:'DAILY_CORE_REQUEST',id,method,args},origin);
 }
 function trackMiniGame(){
   if(!miniGamePage||!visitorToken||launchTracked)return;
   launchTracked=true;
   launchRequest=crypto.randomUUID();
   request('getLinks',launchRequest,[visitorToken]);
 }
 function countMiniGame(result,visitId){
   const links=Array.isArray(result?.links)?result.links:[];
   const blocked=new Set((Array.isArray(result?.blockedLinkIds)?result.blockedLinkIds:[]).map(String));
   const collections=links.filter(link=>{
     if(!link.id||link.visibleToVisitors!==true||blocked.has(String(link.id)))return false;
     try{
       const url=new URL(link.url);
       const path=url.pathname.replace(/\/index\.html$/i,'').replace(/\/$/,'').toLowerCase();
       return url.protocol==='https:'&&(
         (url.hostname==='mini-games-jhpr.onrender.com'&&path==='')||
         (url.hostname==='hibiki2026.github.io'&&path==='/mini-games')
       )&&!url.hash;
     }catch{return false;}
   });
   const named=collections.filter(link=>String(link.title).trim()==='ミニゲーム集');
   const candidates=named.length?named:collections;
   if(candidates.length===1)request('recordLinkClick',crypto.randomUUID(),[candidates[0].id,browser,visitorToken,visitId]);
 }
 function check(){
   if(!origin||document.hidden||(pending&&Date.now()-sent<30000))return;
   pending=crypto.randomUUID();sent=Date.now();
   let proof='';try{proof=localStorage.getItem('linkCorePrivateChatSecretV1')||'';}catch(_){}
    request('checkViewerSession',pending,[token,browser,proof]);
 }
 function lock(){location.replace(root.href);}
 addEventListener('message',event=>{
   function fromBridgeFrame(source){
     while(source&&source!==window){
       if(source===frame.contentWindow)return true;
       const parent=source.parent;
       if(parent===source)break;
       source=parent;
     }
     return false;
   }
   let host;try{host=new URL(event.origin).hostname;}catch{return;}
   if(host!=='script.google.com'&&!host.endsWith('.googleusercontent.com'))return;
   const message=event.data;
   if(message?.type==='DAILY_CORE_BRIDGE_READY'){
     if(!bridgeWindow&&fromBridgeFrame(event.source)){bridgeWindow=event.source;origin=event.origin;check();}
     return;
   }
   if(event.source!==bridgeWindow||event.origin!==origin||message?.type!=='DAILY_CORE_RESPONSE')return;
   if(launchRequest&&message.id===launchRequest){
     const visitId=launchRequest;
     launchRequest='';
     const result=message.result;
     if(message.ok&&result&&!result.termsRequired&&!result.profileRequired&&!result.replyRequired)countMiniGame(result,visitId);
     return;
   }
   if(message.id!==pending)return;
   pending='';
   if(!event.data.ok){if(/LINK_BASE_DOWNTIME(?::|_CONFIG_ERROR)/.test(event.data.error||''))lock();else if(token){token='';check();}return;}
   let unacknowledged=false;const warning=event.data.result?.warning;
   if(warning?.id){try{unacknowledged=localStorage.getItem('linkBaseAcknowledgedWarningV1:'+browser)!==warning.id;}catch{unacknowledged=true;}}
   if(event.data.result?.banned||event.data.result?.downtime?.active||event.data.result?.downtime?.invalid||unacknowledged){lock();return;}
   trackMiniGame();
 });
 setInterval(check,30000);document.addEventListener('visibilitychange',check);
})();
