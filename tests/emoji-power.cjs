const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');

(async () => {
 let calls = 0, response = {enabled:false,emoji:'',target:'non-chat'}, nextTimer = 0;
 const timers = new Map(), listeners = new Map(), window = {addEventListener(){}};
 const document = {
  hidden:false,
  body:{classList:{toggle(){}}},
  getElementById(){return null;},
  querySelector(){return null;},
  addEventListener(name,fn){listeners.set(name,fn);},
  createElement(){return {remove(){}};},
  head:{append(script){
   calls++;
   const callback = new URL(script.src).searchParams.get('callback');
   queueMicrotask(() => window[callback](response));
  }}
 };
 const context = vm.createContext({window,document,URL,Math,Date,
  matchMedia:()=>({matches:false,addEventListener(){}}),
  MutationObserver:class {observe(){}},
  setTimeout(fn,delay){const id=++nextTimer;timers.set(id,{fn,delay});return id;},
  clearTimeout(id){timers.delete(id);}
 });
 const source=fs.readFileSync(path.join(__dirname,'../emoji-broadcast.js'),'utf8');
 vm.runInContext(source,context);
 const settle=()=>new Promise(resolve=>setImmediate(resolve));
 const next=()=>[...timers].find(([,timer])=>timer.delay>=20000);
 await settle();
 assert.equal(calls,1,'initial state is fetched once');
 assert.equal(next()[1].delay,60000,'disabled effect polls less often');
 response={enabled:true,emoji:'',target:'non-chat'};
 const [id,timer]=next();timers.delete(id);timer.fn();
 await settle();
 assert.equal(calls,2);
 assert.equal(next()[1].delay,20000,'enabled effect retains the original cadence');
 document.hidden=true;listeners.get('visibilitychange')();
 assert.equal(next(),undefined,'hidden tab stops the timer');
 document.hidden=false;listeners.get('visibilitychange')();
 await settle();
 assert.equal(calls,3,'visible tab fetches immediately');
 assert.equal(next()[1].delay,20000);
 console.log('PASS adaptive emoji refresh, hidden pause and immediate resume');
})().catch(error=>{console.error(error);process.exitCode=1;});
