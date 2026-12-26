const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm');
const src=require('node:fs').readFileSync(require('node:path').join(__dirname,'../index-page.js'),'utf8');
const part=(a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start);assert(start>=0&&end>start);return src.slice(start,end)};
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){
 const nodes={refreshLinks:{disabled:false},loadStatus:{},list:{replaceChildren(){}}};
 const requests=[],applied=[];
 const ctx={visitorToken:'visitor',visitorReplyLocked:false,$:id=>nodes[id],
  links:[],categories:[],window:{},document:{body:{classList:{toggle(){}}},querySelector:()=>null},
  viewerDirectChat:{open(){}},replyGateBanner:{},render(){},selectedCategory:'',favoritesReady:true,
  applyVisitorLinks(data){applied.push(data.links)},isVisitorAuthError:()=>false,refreshLinkViewCounts(){},
  call:()=>new Promise((resolve,reject)=>requests.push({resolve,reject}))};
 vm.runInNewContext(part("let linkReadRevision","\n}\n")+"\n}",ctx);
 vm.runInNewContext(part('function setVisitorReplyGate(', "document.querySelector('#linksPanel').addEventListener")+part('async function refreshVisitorLinks()',"$('refreshLinks').addEventListener"),ctx);
 return {ctx,nodes,requests,applied};
}
test('a late read cannot overwrite a newer filtered list or unlock its button',async()=>{
 const {ctx,nodes,requests,applied}=fixture();
 const old=ctx.refreshVisitorLinks();ctx.invalidateLinkRead();const latest=ctx.refreshVisitorLinks();
 requests[0].resolve({links:['old']});await old;assert.equal(nodes.refreshLinks.disabled,true);
 requests[1].resolve({links:['new']});await latest;assert.deepEqual(applied,[['new']]);
});
test('reply unlock reports failed reads, allows retry and ignores an earlier success',async()=>{
 const {ctx,nodes,requests,applied}=fixture();
 const old=ctx.refreshVisitorLinks();ctx.setVisitorReplyGate(true);
 requests[0].resolve({links:['old']});await old;assert.equal(applied.length,0);
 ctx.setVisitorReplyGate(false);requests[1].reject(Error('offline'));await tick();
 assert.match(nodes.loadStatus.textContent,/リンクを更新/);assert.equal(nodes.refreshLinks.disabled,false);
 const again=ctx.refreshVisitorLinks();requests[2].resolve({links:['ok']});await again;
 assert.deepEqual(applied,[['ok']]);
});
test('one transient retry for authenticated reads, never replay writes, access errors or speculative login',async()=>{
 let calls=0;
 const ctx={pending:new Map(),visitorToken:'t',visitorWarningResponseSequence:0,waitForBridge:async()=>{},
  crypto:{randomUUID:()=>String(++calls)},GAS_TIMEOUT_MS:30000,bridgeOrigin:'https://example.com',
  setTimeout(fn,ms){if(ms===650)fn()},clearTimeout(){},handleVisitorDowntime(){},
  bridgeWindow:{postMessage({id}){const entry=ctx.pending.get(id);ctx.pending.delete(id);entry.reject(Error(ctx.reason))}}};
 vm.runInNewContext(part('function call(method, ...args)','const $='),ctx);
 for(const [method,token,reason,count] of [['getLinks','t','通信エラー',2],['getLinks','t','認証が必要',1],['getLinks','','通信エラー',1],['saveLink','t','通信エラー',1]]){
  calls=0;ctx.reason=reason;await assert.rejects(ctx.call(method,token),{message:reason});assert.equal(calls,count);
 }
});
test('the service worker lists each versioned script and stylesheet used by the four main screens',()=>{
 const read=name=>require('node:fs').readFileSync(require('node:path').join(__dirname,'..',name),'utf8');
 const cache=read('sw.js');
 for(const page of ['index.html','admin.html','admin-audit.html','memos.html']){
  const assets=Array.from(read(page).matchAll(/(?:href|src)="(\.\/[^"]+\.(?:css|js)\?v=[^"]+)"/g),m=>m[1]);
  assert.ok(assets.length>0,page);
  for(const asset of assets)assert.ok(cache.includes("'"+asset+"'"),page+' missing '+asset);
 }
});
