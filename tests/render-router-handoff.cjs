'use strict';
const assert=require('node:assert/strict');
const test=require('node:test');
const http=require('node:http');
const fs=require('node:fs');
const vm=require('node:vm');
const {webcrypto}=require('node:crypto');
const {createApp}=require('../routing/server.cjs');
const entry='https://my-links-test.onrender.com',target='https://link-base2.onrender.com',other='https://link-base1.onrender.com';
const id='synthetic-browser-01',secret='a'.repeat(64);
const ID='linkCoreNoticeBrowserIdV1',SECRET='linkCorePrivateChatSecretV1',SESSION='linkCoreVisitorSessionV1';
const src=fs.readFileSync(require.resolve('../routing-client.js'),'utf8');
const fixture=(overrides={})=>({v:2,identity:{id,secret},settings:{'linkCoreReadNewLinksV1':'["a"]','blockBlastBest':'1234','floppy2048_level_plays':'{"easy":3,"normal":1}','linkBaseVirtualSaveV1:factory':JSON.stringify({version:1,savedAt:'2026-12-12T00:00:00.000Z',payload:{sold:12}}),'linkBaseVirtualSaveV1:wallet':'{"version":1,"payload":{"balance":500}}','linkCoreAdminToken':'must-not-migrate'},cookies:{linkBaseWallpaperV1:'ocean'},...overrides});
function storage(seed={}){const values=new Map(Object.entries(seed));return {getItem:k=>values.has(k)?values.get(k):null,setItem:(k,v)=>values.set(k,String(v)),removeItem:k=>values.delete(k),get length(){return values.size},key:i=>[...values.keys()][i]}}
function client(local=storage(),session=storage()){
 const context=vm.createContext({localStorage:local,sessionStorage:session,document:{cookie:''},TextEncoder,TextDecoder,Date,console,atob,btoa,Blob,CompressionStream,DecompressionStream,Uint8Array});
 const from=src.indexOf('const ID='),to=src.indexOf('function openDestination(');
 vm.runInContext(src.slice(from,to)+'\nglobalThis.helpers={sanitize,restore,getAuto,saveAuto,clearAuto,settingValid,packPlain,unpackPlain,validMusicPath,gameSaveValid};',context);
 return {...context.helpers,local,session};
}
test('known game saves migrate, wallet and admin tokens never migrate',()=>{
 const x=client(),p=x.sanitize(fixture());
 assert.equal(p.settings.blockBlastBest,'1234');
 assert.equal(JSON.parse(p.settings['linkBaseVirtualSaveV1:factory']).payload.sold,12);
 assert.equal(p.settings['linkBaseVirtualSaveV1:wallet'],undefined);
 assert.equal(p.settings.linkCoreAdminToken,undefined);
 x.restore(p);assert.equal(x.local.getItem(ID),id);assert.equal(x.local.getItem('blockBlastBest'),'1234');
});
test('same visitor merge retains higher scores, unions history, updates newer versioned saves',()=>{
 const local=storage({[ID]:id,[SECRET]:secret,blockBlastBest:'5000',linkCoreReadNewLinksV1:'["b"]',floppy2048_level_plays:'{"easy":1,"hard":4}','linkBaseVirtualSaveV1:factory':JSON.stringify({version:1,savedAt:'2026-12-11T00:00:00Z',payload:{sold:3}})});
 const x=client(local);x.restore(x.sanitize(fixture()));
 assert.equal(local.getItem('blockBlastBest'),'5000');
 assert.deepEqual(JSON.parse(local.getItem('linkCoreReadNewLinksV1')),['b','a']);
 assert.equal(JSON.parse(local.getItem('floppy2048_level_plays')).hard,4);
 assert.equal(JSON.parse(local.getItem('linkBaseVirtualSaveV1:factory')).payload.sold,12);
});
test('different visitor cannot be overwritten and opt-in is revocable',()=>{
 const local=storage({[ID]:'other-browser',[SECRET]:'b'.repeat(64)}),x=client(local);
 assert.throws(()=>x.restore(x.sanitize(fixture())),/identity conflict/);
 assert.equal(local.getItem(ID),'other-browser');
 assert.equal(x.getAuto(id),false);x.saveAuto(id);assert.equal(x.getAuto(id),true);x.clearAuto();assert.equal(x.getAuto(id),false);
});
test('known invalid saved data is reported and source is not modified',()=>{
 const x=client(),p=x.sanitize(fixture({settings:{blockBlastBest:'bad','linkBaseVirtualSaveV1:race':'invalid'}}));
 assert.equal(p.omitted,2);assert.equal(Object.keys(p.settings).length,0);
});
async function withRouter(nodes,fn,options={}){
 const cfg={entries:[entry],publicOrigin:'https://link-base-router.onrender.com',keys:['synthetic-not-an-api-key'],budgets:{'tea-test':5},reserve:500000000};
 const server=http.createServer(createApp(cfg,{discoverNodes:async()=>nodes,...options}));
 await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve)});
 const base='http://127.0.0.1:'+server.address().port;
 const call=async(path,origin,body)=>{const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{Origin:origin,...(body===undefined?{}:{'Content-Type':'application/json'})},body:body===undefined?undefined:JSON.stringify(body)});return {status:res.status,body:await res.json()}};
 try{await fn(call)}finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve))}
}
const node=(origin,remaining,receiver)=>({origin,remaining,receiver,ready:true,latest:Date.now()});
test('receiver is required for migration, normal routes stay unchanged',async()=>{
 await withRouter([node(other,4e9,false),node(target,3e9,true)],async call=>{
  assert.equal((await call('/api/route',entry)).body.destination,other);
  const r=await call('/api/route?receiver=1',entry);assert.equal(r.status,200);assert.equal(r.body.destination,target);assert.equal(r.body.receiverVersion,4);
 });
 await withRouter([node(other,4e9,false)],async call=>{
  const r=await call('/api/route?receiver=1',entry);assert.equal(r.status,503);assert.equal(r.body.error,'no_migration_destination');
 });
});
test('actual AES-GCM ciphertext passes through relay, wrong receiver and replay fail',async()=>{
 await withRouter([node(other,4e9,true),node(target,3e9,true)],async call=>{
  const x=client(),p=x.sanitize(fixture()),encoder=new TextEncoder(),key=await webcrypto.subtle.generateKey({name:'AES-GCM',length:256},true,['encrypt','decrypt']),iv=webcrypto.getRandomValues(new Uint8Array(12));
  const cipher=await webcrypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:encoder.encode(target)},key,encoder.encode(JSON.stringify(p)));
  const b64=v=>Buffer.from(v).toString('base64url');
  // Target is not the current top-ranked receiver but is still eligible.
  const sent=await call('/api/handoff',entry,{destination:target,iv:b64(iv),ciphertext:b64(cipher)});
  assert.equal(sent.status,201);assert.match(sent.body.code,/^[A-Za-z0-9_-]{43}$/);
  assert.equal((await call('/api/redeem',other,{code:sent.body.code})).status,404);
  const got=await call('/api/redeem',target,{code:sent.body.code});assert.equal(got.status,200);
  assert.equal((await call('/api/redeem',target,{code:sent.body.code})).status,404);
  const plain=await webcrypto.subtle.decrypt({name:'AES-GCM',iv:Buffer.from(got.body.iv,'base64url'),additionalData:encoder.encode(target)},key,Buffer.from(got.body.ciphertext,'base64url'));
  const restored=client();restored.restore(restored.sanitize(JSON.parse(new TextDecoder().decode(plain))));
  assert.equal(restored.local.getItem(ID),id);assert.equal(restored.local.getItem('blockBlastBest'),'1234');
  assert.equal(restored.local.getItem('linkCoreAdminToken'),null);
  await assert.rejects(webcrypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:encoder.encode(other)},key,cipher));
 });
});

test('new receiver becomes eligible before the cached metrics expire',async()=>{
 let now=Date.now(),probes=0,reads=0;
 const nodes=[node(other,4e9,false),node(target,3e9,false)];
 await withRouter(nodes,async call=>{
  assert.equal((await call('/api/route?receiver=1',entry)).body.error,'no_migration_destination');
  now+=16000;
  const found=await call('/api/route?receiver=1',entry);
  assert.equal(found.status,200);assert.equal(found.body.destination,target);
  assert.equal(reads,1);assert.equal(probes,2);
  assert.equal((await call('/api/route?receiver=1',entry)).body.destination,target);
  assert.equal(probes,2);
 },{clock:()=>now,discoverNodes:async()=>{reads++;return nodes},probeReceiver:async o=>{probes++;return o===target}});
});


test('V4 preserves additional verified preferences and original/native game data without copying credentials',()=>{
 const x=client(),fruit={version:1,score:42,fruits:[{level:0,x:20,y:30}],current:0,next:1};
 const save=JSON.stringify(fruit),code='SUIKA6-'+Buffer.from(save).toString('base64');
 const state=x.sanitize(fixture({settings:{'linkBaseSeasonalEmojiV1':'1','lb-gas-ranking-name':'利用者','linkBaseRegisteredBrowserV1':JSON.stringify({browserId:id,registered:true}),['linkBaseAcknowledgedWarningV1:'+id]:'12345678-1234-1234-1234-123456789abc','lb-native-suika':save,'lb-import-code:suika':code,'lb-original-progress:suika':code,'lb-native-pacman':'invalid','linkCoreAdminToken':'no','linkBaseVirtualSaveV1:player':'no','lb-gas-ranking-record.v1:abc':'no'},playlists:[{id:'example',name:'曲',paths:['音楽/曲 1.mp3','../unsafe.mp3']}]}));
 assert.equal(state.settings['lb-native-suika'],save);assert.equal(state.settings['lb-import-code:suika'],code);assert.equal(state.settings['lb-original-progress:suika'],code);assert.equal(state.settings.linkBaseSeasonalEmojiV1,'1');assert.equal(state.settings['lb-gas-ranking-name'],'利用者');assert.equal(state.settings['linkBaseRegisteredBrowserV1'],JSON.stringify({browserId:id,registered:true}));assert.equal(state.settings['linkBaseAcknowledgedWarningV1:'+id],'12345678-1234-1234-1234-123456789abc');assert.equal(state.settings['lb-native-pacman'],undefined);assert.equal(state.settings['linkCoreAdminToken'],undefined);assert.equal(state.settings['linkBaseVirtualSaveV1:player'],undefined);assert.equal(state.settings['lb-gas-ranking-record.v1:abc'],undefined);assert.equal(state.playlists[0].paths.join(','),'音楽/曲 1.mp3');
 x.restore(state);assert.equal(x.local.getItem('lb-native-suika'),save);
});
test('V4 keeps an existing conflicting game save and validates nickname and music paths',()=>{
 const x=client(storage({[ID]:id,[SECRET]:secret,'lb-native-suika':JSON.stringify({version:1,score:200,fruits:[],current:0,next:1})}));
 const incoming=JSON.stringify({version:1,score:5,fruits:[],current:0,next:1});
 const p=x.sanitize(fixture({settings:{'lb-native-suika':incoming,'lb-gas-ranking-name':'bot'}}));
 assert.equal(p.settings['lb-gas-ranking-name'],undefined);assert.equal(x.restore(p).skipped,1);assert.equal(JSON.parse(x.local.getItem('lb-native-suika')).score,200);
 for(const path of ['../x.mp3','/x.mp3','https://x/y.mp3','a\\\\b.mp3','a/%2e%2e/x.mp3'])assert.equal(x.validMusicPath(path),false);
 assert.equal(x.validMusicPath('音楽/曲 1.mp3'),true);
});
test('V4 packs large data without dropping fields; gzip decode is bounded',async()=>{
 const x=client(),p={data:'a'.repeat(900000)};
 const packed=await x.packPlain(p);assert.ok(packed.byteLength<512000);assert.deepEqual(JSON.parse(new TextDecoder().decode(await x.unpackPlain(packed))),p);
 const small={data:'small'};assert.deepEqual(JSON.parse(new TextDecoder().decode(await x.unpackPlain(await x.packPlain(small)))),small);
 await assert.rejects(x.packPlain({data:'a'.repeat(2000000)}),/payload_too_large/);
 const compressed=await new Response(new Blob(['x'.repeat(2000001)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
 await assert.rejects(x.unpackPlain(new Uint8Array(compressed)),/payload_too_large/);
});


test('latest main wallpaper choices are preserved during handoff',()=>{
 const x=client();for(const wallpaper of ['california','nordic','miami'])assert.equal(x.sanitize(fixture({cookies:{linkBaseWallpaperV1:wallpaper}})).cookies.linkBaseWallpaperV1,wallpaper);
});

test('production routing is opt-in and preserves local fallback, deep links and offline use',()=>{
 const script=fs.readFileSync(require.resolve('../index.html'),'utf8').split('<script id="lb-routing-first">')[1].split('</script>')[0];
 function run(origin,enabled,overrides={},online=true){
  let redirect;const window={};window.top=window.self=window;
  vm.runInNewContext(enabled?script.replace('productionRouting=false','productionRouting=true'):script,{window,navigator:{onLine:online},location:{origin,pathname:'/',replace:url=>redirect=url,...overrides}});
  return redirect;
 }
 assert.equal(run(entry,false),'/routing-live.html');
 assert.equal(run(target,true),undefined);
 for(const name of ['phdf','fzej']){
  const url='https://my-links-'+name+'.onrender.com';
  assert.equal(run(url,false),undefined);
  assert.equal(run(url,true),'/routing-live.html');
  assert.equal(run(url,true,{},false),undefined);
  for(const options of [{search:'?routing=local'},{hash:'#chat'},{pathname:'/admin.html'}])assert.equal(run(url,true,options),undefined);
 }
});

test('routing failures replace the page with LINK BASE1 without forwarding private data',async()=>{
 const fallback='https://link-base1.onrender.com/';
 const html=fs.readFileSync('routing-live.html','utf8');
 assert.doesNotMatch(html+src,/通常の画面へ戻る/);
 for(const scenario of ['metrics_unavailable','no_migration_destination','network','receive','success']){
  const urls=[],calls=[];
  const ctx={TextEncoder,TextDecoder,URL,URLSearchParams,AbortController,setTimeout,clearTimeout,
   location:{origin:scenario==='receive'?target:entry,search:'?entry=1',hash:'#invalid',replace:url=>urls.push(url)},
   history:{replaceState(){}},document:{body:{dataset:{routingPage:scenario}},getElementById:()=>({})},
   window:{LINK_BASE_ROUTER_ORIGIN:'https://link-base-router.onrender.com'},
   fetch:async url=>{calls.push(url);if(scenario==='network')throw Error('network');
    return {ok:scenario==='success',json:async()=>scenario==='success'?{destination:target,measuredAt:Date.now()}:{error:scenario}}}};
  await vm.runInNewContext(src.replace('const state=await collect();','const state={settings:{},cookies:{},playlists:[],assets:[]};'),ctx);
  assert.equal(calls.length,scenario==='receive'?0:1);
  assert.deepEqual(urls,[scenario==='success'?target+'/':fallback]);
 }
});

test('sticky destinations survive changing traffic, separate IDs, and share across production entrances',async()=>{
 const a='https://my-links-phdf.onrender.com',b='https://my-links-fzej.onrender.com';
 const stores={[a]:storage(),[b]:storage()};
 let destination=target,requests=0,collections=0;
 async function visit(url){
  const u=new URL(url);let next='';
  const ctx={TextEncoder,TextDecoder,URL,URLSearchParams,AbortController,setTimeout,clearTimeout,
   localStorage:stores[u.origin],location:{origin:u.origin,search:u.search,hash:u.hash,replace:v=>next=v},
   document:{body:{dataset:{routingPage:'entry'}},getElementById:()=>({})},window:{LINK_BASE_ROUTER_ORIGIN:'https://link-base-router.onrender.com'},
   collectFake(){collections++;return {settings:{},cookies:{},playlists:[],assets:[]}},
   fetch:async()=>{requests++;return {ok:true,json:async()=>({destination,receiver:true,receiverVersion:4,measuredAt:Date.now()})}}};
  await vm.runInNewContext(src.replace('const state=await collect();','const state=collectFake();'),ctx);
  return next;
 }
 assert.equal(await visit(await visit(await visit(b))),target+'/');
 destination=other;
 assert.equal(await visit(a),target+'/');
 assert.equal(await visit(b),target+'/');
 assert.equal(await visit(a),target+'/');
 assert.equal(requests,1);assert.equal(collections,2);
 stores[a].setItem(ID,'different-user');
 assert.equal(await visit(a),other+'/');
 stores[a].removeItem(ID);
 assert.equal(await visit(a),target+'/');
 stores[b]=storage();
 assert.equal(await visit(await visit(await visit(b))),target+'/');
 assert.equal(requests,2);
 stores[a].setItem('linkBaseRouteV1:guest','https://example.org');
 assert.equal(await visit(a),target+'/');
});

test('legacy visitor tokens never migrate, while identity and game saves survive',()=>{
 const legacy={token:'private-session',browserId:id,expiresAt:Date.now()+60000};
 const x=client(),payload=fixture({session:legacy});
 const safe=x.sanitize(payload);
 assert.equal(Object.hasOwn(safe,'session'),false);
 assert.ok(!JSON.stringify(safe).includes(legacy.token));
 x.restore({...safe,session:legacy});
 assert.equal(x.session.getItem(SESSION),null);
 assert.equal(x.local.getItem(ID),id);
 assert.equal(x.local.getItem(SECRET),secret);
 assert.equal(x.local.getItem('blockBlastBest'),'1234');
 assert.doesNotMatch(src,/sessionStorage\.getItem\(SESSION\)|sessionStorage\.setItem\(SESSION,/);
});
