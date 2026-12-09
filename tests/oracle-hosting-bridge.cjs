// No live data/network: verify the existing bridge still restricts origin,
// parent window and RPC methods after adding the authorized deployment origin.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const html=fs.readFileSync(require('node:path').join(__dirname,'..','bridge.html'),'utf8');
const source=html.match(/<script>([\s\S]*?)<\/script>/)[1];
const handlers={},calls=[],messages=[];
const parent={postMessage:(data,origin)=>messages.push({data,origin})};
let success;
const runner={withSuccessHandler(fn){success=fn;return this;},withFailureHandler(){return this;},
  getLinks(...args){calls.push(args);success({links:[]});}};
const window={top:parent,addEventListener:(event,fn)=>handlers[event]=fn};
vm.runInNewContext(source,{window,google:{script:{run:runner}},console:{error(){}}});
const send=(origin,method='getLinks',source=parent)=>handlers.message({origin,source,data:{type:'DAILY_CORE_REQUEST',id:'fixture',method,args:['fixture-token']}});
const allowed=['https://morigu812-svg.github.io','https://my-links-phdf.onrender.com','https://my-links-test.onrender.com','https://my-links-fzej.onrender.com','https://linkbase.freemyip.com'];
handlers.load();
assert.deepEqual(messages.map(m=>m.origin),allowed);
for(const origin of allowed)send(origin);
assert.equal(calls.length,allowed.length);
send('https://linkbase.freemyip.com.evil.invalid');
send('http://linkbase.freemyip.com');
send('https://linkbase.freemyip.com:8443');
send(allowed.at(-1),'getLinks',{postMessage(){}});
send(allowed.at(-1),'oracleCoreRpc_');
assert.equal(calls.length,allowed.length);
assert.ok(messages.every(m=>allowed.includes(m.origin)));
console.log('ORACLE_HOSTING_BRIDGE_OK');
