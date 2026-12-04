// Browser-ID based entry routing; private-data authorization stays on the server.
(()=>{'use strict';
 const source=document.currentScript.src;
 let allowed=false;
 try{allowed=/^[A-Za-z0-9_-]{8,100}$/.test(localStorage.getItem('linkCoreNoticeBrowserIdV1')||'');}catch{}
 if(!allowed){document.documentElement.style.visibility='hidden';location.replace(new URL('login-required.html',source).href);}
 if(allowed){
  const script=document.createElement('script');
  script.src=new URL('visitor-downtime.js?v=2',source).href;
  document.head.append(script);
  document.addEventListener('DOMContentLoaded',()=>{
   const style=document.createElement('link');
   style.rel='stylesheet';
   style.href=new URL('../emoji-broadcast.css?v=2',source).href;
   const effects=document.createElement('script');
   effects.src=new URL('../emoji-broadcast.js?v=3',source).href;
   document.head.append(style,effects);
  },{once:true});
 }
})();
