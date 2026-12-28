// Only the top-level LINK BASE admin page receives snapshots. Nothing is stored.
if(location.pathname==='/admin.html' && window===window.top){
  const key=crypto.randomUUID();
  document.documentElement.dataset.lbCapture='1';
  let live=null;
  function ready(){
    return location.pathname==='/admin.html'&&document.querySelector('#authGate.is-hidden')&&
      document.querySelector('#browsePanel:not([hidden]) #browseMode')?.value==='capture';
  }
  function stop(){
    if(!live)return;
    const port=live;
    live=null;
    port.disconnect();
    window.postMessage({type:'lb-end'},location.origin);
  }
  function deliver(msg,stream){
    if(!ready()||typeof msg.html!=='string'||msg.html.length>5000000)return false;
    window.postMessage({type:'lb-import',html:msg.html,base:msg.base,partial:msg.partial,stream},location.origin);
    return true;
  }
  chrome.runtime.onMessage.addListener((msg,sender,respond)=>{
    if(sender.id!==chrome.runtime.id||!ready())return;
    if(msg.type==='lb-ready')return void respond({key});
    if(msg.type!=='lb-import'||msg.key!==key)return;
    stop();
    respond({accepted:deliver(msg,false)});
  });
  chrome.runtime.onConnect.addListener(port=>{
    if(port.sender?.id!==chrome.runtime.id||port.name!=='lb-view:'+key||!ready())return port.disconnect();
    stop();live=port;
    port.onDisconnect.addListener(()=>{if(live===port)stop();});
    port.onMessage.addListener(msg=>{
      if(live!==port)return;
      if(!deliver(msg,true))return stop();
      port.postMessage({type:'ack'});
    });
  });
  document.addEventListener('click',event=>{
    if(!event.isTrusted||!live||!ready())return;
    if(event.target.closest('#focusOrigin'))live.postMessage({type:'focus'});
    if(event.target.closest('#browseRefresh'))live.postMessage({type:'refresh'});
  },true);
  window.addEventListener('lb-stop-capture',stop);
  window.addEventListener('pagehide',stop);
}
