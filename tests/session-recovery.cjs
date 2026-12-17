const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const read=file=>fs.readFileSync(file,'utf8');
const visitor=read('index-page.js');
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('lock retry reuses visit ID and stops on login change',async()=>{
 const args=[],ctx={visitorToken:'one',getNoticeBrowserId:()=> 'browser1',setTimeout:f=>f(),call:async(...a)=>{args.push(a);if(args.length===1)throw Error('ロックのタイムアウト');return {ok:true}}};
 vm.runInNewContext(visitor.slice(visitor.indexOf('async function saveLinkVisit('),visitor.indexOf('const linkVisitDuration=')),ctx);
 assert.ok((await ctx.saveLinkVisit('a','browser1','one','visit')).ok);
 assert.equal(args.length,2);assert.deepEqual(args[0],args[1]);
 args.length=0;ctx.setTimeout=f=>{ctx.visitorToken='two';f()};
 await ctx.saveLinkVisit('a','browser1','one','visit');assert.equal(args.length,1);
});
test('chat ignores a response received after logout and refreshes rejected credentials',async()=>{
 let issued=0,respond;
 const window={},ctx={window,clearTimeout,AbortSignal,fetch:()=>new Promise(resolve=>respond=resolve)};
 vm.runInNewContext(read('chat-realtime.js'),ctx);
 const chat=window.createChatRealtime(async()=>({direct:true,expiresAt:Date.now()+120000,token:++issued}),()=>{});
 const first=chat.read({});await tick();respond({status:401,ok:false,json:async()=>({message:'expired'})});
 await assert.rejects(first,/expired/);
 const second=chat.read({});await tick();assert.equal(issued,2);chat.stop();
 respond({ok:true,json:async()=>['old']});await assert.rejects(second,/終了/);
});
test('return to foreground while offline pulse is pending sends a fresh update',async()=>{
 const pending=[],ctx={visitorToken:'one',visitorDowntimeDialog:{open:false},call:(_,active)=>new Promise(resolve=>pending.push({active,resolve})), $:()=>({})};
 vm.runInNewContext(visitor.slice(visitor.indexOf('let visitorOnlineBusy'),visitor.indexOf('setInterval(',visitor.indexOf('let visitorOnlineBusy'))),ctx);
 const first=ctx.refreshVisitorOnline(false);await ctx.refreshVisitorOnline(true);
 pending[0].resolve({count:0});await first;assert.equal(pending[1].active,true);pending[1].resolve({count:1});
});
