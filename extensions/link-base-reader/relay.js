// One in-memory, document-bound channel. No network, storage or background polling.
chrome.runtime.onConnect.addListener(source=>{
  if(source.name!=='lb-stream'||source.sender?.id!==chrome.runtime.id||
      source.sender.frameId!==0||!source.sender.tab||!/^https?:/.test(source.sender.url||''))return source.disconnect();
  let receiver=null,closed=false;
  function stop(){
    if(closed)return;
    closed=true;
    receiver?.disconnect();
    source.disconnect();
  }
  source.onDisconnect.addListener(stop);
  source.onMessage.addListener(msg=>{
    try{
      if(receiver&&msg?.type==='heartbeat')return;
      if(!msg||typeof msg.html!=='string'||msg.html.length>5000000||
         msg.base!==new URL(source.sender.url).origin+'/')return stop();
      if(!receiver){
        if(msg.type!=='start'||!Number.isInteger(msg.id)||typeof msg.key!=='string')return stop();
        receiver=chrome.tabs.connect(msg.id,{frameId:0,name:'lb-view:'+msg.key});
        receiver.onDisconnect.addListener(stop);
        receiver.onMessage.addListener(m=>{
          if(m.type==='ack'||m.type==='refresh')source.postMessage({type:m.type});
          if(m.type==='focus')chrome.tabs.update(source.sender.tab.id,{active:true}).catch(stop);
        });
      }
      receiver.postMessage({type:'update',html:msg.html,base:msg.base,partial:msg.partial});
    }catch{stop();}
  });
});
