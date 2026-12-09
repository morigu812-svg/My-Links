// Test the original and new nested Oracle portal bridges with fictional data.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const source=read('bridge.html').match(/<script>([\s\S]*?)<\/script>/)[1];
const oracle='https://linkbase.freemyip.com';
const allowed=['https://morigu812-svg.github.io','https://my-links-phdf.onrender.com','https://my-links-test.onrender.com','https://my-links-fzej.onrender.com',oracle];
function setup(nested){
  const handlers={},calls=[],messages=[];
  const top={postMessage:(data,origin)=>messages.push({receiver:top,data,origin})};top.parent=top;
  const app=nested?{parent:top,postMessage:(data,origin)=>messages.push({receiver:app,data,origin})}:top;
  const outer={parent:app,postMessage:(data,origin)=>messages.push({receiver:outer,data,origin})};
  let success;
  const runner={withSuccessHandler(fn){success=fn;return this;},withFailureHandler(){return this;},
    getLinks(...args){calls.push(args);success({links:[]});}};
  const window={top,parent:outer,addEventListener:(event,fn)=>handlers[event]=fn};
  vm.runInNewContext(source,{window,google:{script:{run:runner}},console:{error(){}}});
  const send=(origin,method='getLinks',source=app)=>handlers.message({origin,source,data:{type:'DAILY_CORE_REQUEST',id:'fixture',method,args:['fixture-token']}});
  handlers.load();
  return {top,app,outer,send,messages,calls};
}
for(const origin of allowed){
  const s=setup(false);
  assert.deepEqual(s.messages.filter(m=>m.receiver===s.top).map(m=>m.origin),allowed);
  s.send(origin);assert.equal(s.calls.length,1);
  s.send('https://linkbase.freemyip.com.evil.invalid');s.send('http://linkbase.freemyip.com');
  s.send(oracle+':8443');s.send(origin,'getLinks',{postMessage(){}});s.send(origin,'oracleCoreRpc_');
  assert.equal(s.calls.length,1);
}
const s=setup(true);
assert.ok(s.messages.some(m=>m.receiver===s.app&&m.origin===oracle&&m.data.type==='DAILY_CORE_BRIDGE_READY'));
assert.ok(s.messages.filter(m=>m.receiver!==s.top).every(m=>m.origin===oracle));
s.send(allowed[1]); // Render/GitHub origins must remain top-level.
s.send(oracle,'getLinks',{postMessage(){}});
s.send(oracle,'oracleCoreRpc_');
assert.equal(s.calls.length,0);
s.send(oracle);assert.equal(s.calls.length,1);
assert.ok(s.messages.some(m=>m.receiver===s.app&&m.origin===oracle&&m.data.type==='DAILY_CORE_RESPONSE'));
s.send(oracle,'getLinks',s.top);s.send(oracle,'getLinks',s.outer);
assert.equal(s.calls.length,1); // established ancestor cannot be rebound
const html=read('OraclePortal.html');
assert.equal((html.match(/<iframe\b/g)||[]).length,1);
assert.match(html,/src="https:\/\/linkbase\.freemyip\.com\/"/);
assert.ok(!html.includes('ALLOWALL'));
const code=read('Code.gs'),start=code.indexOf('function doGet(e)'),end=code.indexOf('\n/**',start);
const calls=[];
const output={setTitle(){return this;},addMetaTag(){return this;},setXFrameOptionsMode(){return this;}};
const doGet=vm.runInNewContext(code.slice(start,end)+'\ndoGet',{
  HtmlService:{createHtmlOutputFromFile:name=>{calls.push(name);return output;},XFrameOptionsMode:{ALLOWALL:'ALLOWALL'}},
  APP_TITLE:'LINK BASE',ensureSheet_:()=>calls.push('ensureSheet'),
  miniGamesRankingDoGet_:()=>calls.push('ranking'),emojiBroadcastResponse_:()=>calls.push('emoji'),
});
doGet({parameter:{mode:'portal',url:'https://untrusted.invalid'}});
doGet({parameter:{mode:'bridge'}});doGet({parameter:{mode:'miniRanking'}});doGet({parameter:{mode:'emojiBroadcast'}});
doGet({parameter:{}});assert.deepEqual(calls,['OraclePortal','bridge','ranking','emoji','ensureSheet','index']);
console.log('ORACLE_HOSTING_BRIDGE_AND_GAS_PORTAL_OK');
