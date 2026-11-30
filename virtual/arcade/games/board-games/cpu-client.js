/* CPU tasks have a deadline even if a Web Worker silently fails to reply. */
(()=>{let worker,pending,serial=0;
 function cancel(){
  serial++;worker?.terminate();worker=null;
  if(pending){clearTimeout(pending.timer);const resolve=pending.resolve;pending=null;resolve(null);}
 }
 window.BoardCpu={cancel,choose(data){
  cancel();const id=serial;
  return new Promise(resolve=>{
   const finish=move=>{if(id!==serial||!pending)return;clearTimeout(pending.timer);worker?.terminate();worker=null;pending=null;resolve(move);};
   try{
    worker=new Worker('cpu-worker.js?v=ranked1');
    pending={resolve,timer:setTimeout(()=>finish(null),8000)};
    worker.onmessage=e=>finish(e.data?.error?null:e.data?.result?.move||null);
    worker.onerror=()=>finish(null);
    worker.onmessageerror=()=>finish(null);
    worker.postMessage(data);
   }catch(_){if(pending)finish(null);else{worker?.terminate();worker=null;resolve(null);}}
  });
 }};
})();
