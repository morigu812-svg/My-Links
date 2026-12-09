import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,randomBytes} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,lstatSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {once} from 'node:events';
import {importCoreBackup} from './legacy/core-import.mjs';
import {activateCoreStage,openCoreStore} from './core-store.mjs';
import {coreRpcFromEnv,createCoreRpc,coreRpcPath} from './core-rpc.mjs';
import {createApiServer} from './server.mjs';
import {LINK_FIELDS} from './legacy/link-schema.mjs';
import {OFFICIAL_FIELDS,TRASH_FIELDS,MEMO_FIELDS} from './legacy/auxiliary-schema.mjs';
const date='2026-12-09T01:00:00.000Z',time=Date.parse('2026-12-09T02:00:00.000Z');
const key='d'.repeat(64),issuer='fictional-core-service';
const nonce=()=>randomBytes(16).toString('hex');
const plain=x=>JSON.parse(JSON.stringify(x));
const row=(fields,v)=>fields.map(([h])=>v[h]??'');
const table=(fields,...values)=>[fields.map(f=>f[0]),...values.map(v=>row(fields,v))];
function fixture(){
  const base={ID:'l1','タイトル':'資料','URL':'https://example.invalid/','カテゴリ':'学習','メモ':'テスト',
    'お気に入り':true,'作成日時':date,'更新日時':date,'利用者に公開':true,'開き方':'internal','NEWラベル':false,
    '非公開フィルター':'["テスト制限"]','サムネイルURL':'./assets/site-thumbnails/example.webp'};
  return {format:'link-base-core-backup',version:1,capturedAt:date,tables:{
    Links:table(LINK_FIELDS,base,{...base,ID:'l2','利用者に公開':false},{...base,ID:'l3','非公開フィルター':'invalid'}),
    Trash:table(TRASH_FIELDS,{...base,ID:'t1','削除日時':date}),
    OfficialLinks:table(OFFICIAL_FIELDS,{ID:'o1','サイト名':'公式','URL':'https://official.example.invalid/','作成日時':date,'更新日時':date}),
    Memos:table(MEMO_FIELDS,{ID:'m1','タイトル':'内部メモ','本文':'検証専用本文','作成日時':date,'更新日時':date}),
  }};
}
async function withStore(fn){
  const dir=mkdtempSync(join(tmpdir(),'linkbase-core-store-'));let store;
  try{
    const input=join(dir,'backup.json'),stage=join(dir,'stage'),path=join(dir,'core.sqlite');
    writeFileSync(input,JSON.stringify(fixture()),{mode:0o600});
    importCoreBackup(input,stage);
    const activated=activateCoreStage(stage,path);
    store=openCoreStore(path);
    return await fn({dir,stage,path,activated,store});
  }finally{try{store?.close();}catch{}rmSync(dir,{recursive:true,force:true});}
}
const mutation=(s,op,args,n=nonce())=>s.execute(op,args,{nonce:n,time});
const args={id:'l1',title:'変更済み',url:'https://example.invalid/new',category:'資料',memo:'更新',visibleToVisitors:false,openMode:'external',isNew:true};
test('activation preserves all four collections and creates a private independent primary database',()=>withStore(({stage,path,activated,store})=>{
  assert.deepEqual(activated.counts,{Links:3,Trash:1,OfficialLinks:1,Memos:1});
  assert.match(activated.datasetId,/^[a-f0-9]{32}$/);
  assert.equal(lstatSync(path).mode&0o077,0);
  assert.equal(store.execute('links.get',{}).links[0].favorite,true);
  assert.equal(store.execute('links.get',{}).links[2].excludedFilters,null);
  assert.equal(store.execute('memos.get',{}).memos[0].body,'検証専用本文');
  assert.throws(()=>activateCoreStage(stage,path),/EEXIST/);
  assert.equal(store.execute('links.get',{}).links.length,3);
}));
test('all core CRUD operations preserve metadata and survive restart; move/restore is atomic',()=>withStore(({path,store})=>{
  let result=mutation(store,'links.save',args);
  const link=result.links.find(r=>r.id==='l1');
  assert.equal(link.createdAt,date);assert.equal(link.updatedAt,new Date(time).toISOString());
  assert.equal(link.favorite,true);assert.equal(link.thumbnailUrl,'./assets/site-thumbnails/example.webp');
  assert.deepEqual(link.excludedFilters,['テスト制限']);
  assert.equal(result.operation.action,'編集');
  mutation(store,'links.save',{...args,id:'l3',visibleToVisitors:true});
  assert.equal(store.execute('links.get',{}).links.find(r=>r.id==='l3').excludedFilters,null);
  mutation(store,'links.save',{...args,id:'new',excludedFilters:[],thumbnailUrl:''});
  mutation(store,'links.delete',{id:'l1'});
  assert.equal(store.execute('links.get',{}).links.some(r=>r.id==='l1'),false);
  assert.equal(store.execute('trash.get',{}).trash[0].thumbnailUrl,link.thumbnailUrl);
  assert.throws(()=>mutation(store,'links.save',args),/id_in_trash/);
  mutation(store,'trash.restore',{id:'l1'});
  assert.deepEqual(store.execute('links.get',{}).links.at(-1),link);
  mutation(store,'trash.delete',{id:'t1'});
  mutation(store,'links.delete',{id:'new'});
  assert.deepEqual(mutation(store,'trash.empty',{}),{ok:true,deleted:1,trash:[]});
  const official={id:'o2',name:'公式2',url:'https://official.example.invalid/2',description:'説明',icon:'📚',kind:'custom'};
  mutation(store,'official.save',official);mutation(store,'official.delete',{id:'o1'});
  mutation(store,'memos.save',{id:'m2',title:'追加メモ',body:'本文\n二行目'});
  mutation(store,'memos.delete',{id:'m1'});
  const n=nonce();mutation(store,'links.save',{...args,id:'l2'},n);
  const reopened=openCoreStore(path);
  try{
    assert.throws(()=>mutation(reopened,'links.save',{...args,id:'l2',title:'再送'},n),/replayed_request/);
    assert.equal(reopened.execute('links.get',{}).links.find(r=>r.id==='l2').title,'変更済み');
    assert.equal(reopened.execute('official.get',{}).links[0].id,'o2');
    assert.equal(reopened.execute('memos.get',{}).memos[0].body,'本文\n二行目');
    assert.deepEqual(reopened.execute('trash.get',{}).trash,[]);
  }finally{reopened.close();}
}));
test('malformed writes do not alter stored records and cannot set hidden fields',()=>withStore(({store})=>{
  const before=store.execute('links.get',{});
  for(const bad of [
    {...args,url:'javascript:alert(1)'},{...args,thumbnailUrl:'http://example.invalid/a'},
    {...args,favorite:false},{...args,createdAt:'new'},{...args,visibleToVisitors:'true'},
    {...args,excludedFilters:null},{...args,title:' '},{...args,memo:'x'.repeat(10001)},
  ])assert.throws(()=>mutation(store,'links.save',bad),/invalid_input/);
  assert.throws(()=>mutation(store,'trash.restore',{id:'missing'}),/not_found/);
  assert.throws(()=>mutation(store,'links.delete',{id:'l1',other:true}),/invalid_input/);
  assert.deepEqual(store.execute('links.get',{}),before);
  assert.equal(store.execute('trash.get',{}).trash.length,1);
}));
function envelope(store,op,args={},overrides={},signKey=key){
  const payload=JSON.stringify({v:1,aud:'linkbase-oracle-core-v1',iss:issuer,datasetId:store.datasetId,iat:time,nonce:nonce(),op,args,...overrides});
  return {payload,signature:createHmac('sha256',signKey).update(payload).digest('hex')};
}
test('actual HTTP endpoint denies unsigned, cross-origin, stale, replayed, wrong dataset and invalid operations',()=>withStore(async({store,path})=>{
  assert.equal(coreRpcFromEnv({}),null);
  assert.throws(()=>coreRpcFromEnv({ORACLE_CORE_ENABLED:'1'}),/configuration/);
  const server=createApiServer({coreRpc:createCoreRpc({store,issuer,key,now:()=>time})});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port+coreRpcPath;
  const send=async(body,headers={})=>{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(body)});return [r.status,await r.json(),r.headers];};
  try{
    assert.equal((await fetch(url)).status,405);
    assert.equal((await send({}))[0],400);
    assert.equal((await send(envelope(store,'links.get',{}, {},'a'.repeat(64))))[0],401);
    assert.equal((await send(envelope(store,'links.get',{}, {iat:time-30001})))[0],401);
    assert.equal((await send(envelope(store,'links.get',{}, {datasetId:'0'.repeat(32)})))[0],400);
    assert.equal((await send(envelope(store,'sql.query')))[0],400);
    assert.equal((await send(envelope(store,'memos.get'),{Origin:'https://example.invalid'}))[0],403);
    const proof=envelope(store,'links.get');
    const [status,value,headers]=await send(proof);
    assert.equal(status,200);assert.equal(value.result.links.length,3);
    assert.equal(headers.get('access-control-allow-origin'),null);assert.equal(headers.get('cache-control'),'no-store');
    assert.equal((await send(proof))[0],409);
    assert.equal((await send(envelope(store,'links.save',args)))[0],200);
    assert.equal((await send(envelope(store,'memos.get')))[1].result.memos[0].id,'m1');
    assert.equal((await fetch(url+'?unexpected=1')).status,404);
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
  const config={ORACLE_CORE_ENABLED:'1',ORACLE_CORE_DB:path,ORACLE_CORE_DATASET_ID:store.datasetId,ORACLE_CORE_ISSUER:issuer,ORACLE_CORE_SHARED_KEY:key};
  const enabled=coreRpcFromEnv(config);enabled.close();
  assert.throws(()=>coreRpcFromEnv({...config,ORACLE_CORE_DATASET_ID:'0'.repeat(32)}),/Wrong core dataset/);
  assert.throws(()=>coreRpcFromEnv({...config,ORACLE_MIGRATION_CHECK_ENABLED:'1',ORACLE_MIGRATION_SHARED_KEY:key}),/distinct/);
}));

const gasSource=readFileSync(new URL('../Code.gs',import.meta.url),'utf8');
function gasHarness(store){
  const props={ORACLE_CORE_ENABLED:'1',ORACLE_CORE_API_ORIGIN:'https://core.example.invalid',ORACLE_CORE_ISSUER:issuer,
    ORACLE_CORE_SHARED_KEY:key,ORACLE_CORE_DATASET_ID:store.datasetId};
  const calls=[],audit=[];let profileRequired=false,replyRequired=false,terms=false,filter='通常',admin=true,visitor=true,memo=true,failed=false;
  const gate=(condition)=>{if(!condition)throw Error('auth denied');};
  const isValid=(role,token)=>role==='ADMIN'?admin&&token==='admin':role==='VISITOR'?visitor&&token==='visitor':false;
  const ctx=runInNewContext(gasSource+'\n({getLinks,saveLink,deleteLink,restoreTrash,getTrash,deleteTrashPermanently,emptyTrash,getOfficialLinks,saveOfficialLink,deleteOfficialLink,getMemos,saveMemo,deleteMemo,'+
    'replaceDependencies:function(d) { requireAdmin_=d.requireAdmin;requireMemo_=d.requireMemo;requireLinkViewer_=d.requireViewer;'+
    'isSessionValid_=d.isValid;visitorProfileRequired_=d.profileRequired;visitorReplyGate_=d.replyRequired;'+
    'visitorTermsStatusForBrowser_=d.terms;visitorProfileBrowser_=d.browser;readVisitorChatProfile_=d.profile;'+
    'visitorBlockedLinkIds_=d.blocked;linkPublicationOptions_=d.publication;recordLinkOperation_=d.record;auditAdminOperation_=d.audit;'+
    'readChunkedJsonCache_=d.noCache;writeChunkedJsonCache_=d.noCache;}});',{
      PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]})},
      Utilities:{getUuid:()=>nonce(),Charset:{UTF_8:'UTF-8'},computeHmacSha256Signature:(p,k)=>Array.from(createHmac('sha256',k).update(p).digest())},
      UrlFetchApp:{fetch:(url,options)=>{
        assert.equal(url,'https://core.example.invalid'+coreRpcPath);
        assert.equal(options.followRedirects,false);assert.equal(options.validateHttpsCertificates,true);
        const {payload,signature}=JSON.parse(options.payload);
        assert.equal(signature,createHmac('sha256',key).update(payload).digest('hex'));
        const proof=JSON.parse(payload);
        assert.equal(proof.datasetId,store.datasetId);
        assert.equal(proof.aud,'linkbase-oracle-core-v1');
        assert.ok(!Object.hasOwn(proof,'token'));assert.ok(!Object.hasOwn(proof,'role'));
        calls.push(proof.op);
        if(failed)throw Error('network');
        const result=store.execute(proof.op,plain(proof.args),{nonce:proof.nonce,time});
        return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({ok:true,v:1,datasetId:store.datasetId,nonce:proof.nonce,op:proof.op,result})};
      }},
      LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
      CacheService:{getScriptCache:()=>({get:()=> 'fixture-browser',put:()=>{}})},
      SpreadsheetApp:{openById:()=>{throw Error('unexpected spreadsheet core access');}},
      console:{log:()=>{},warn:()=>{},error:()=>{}},
    });
  ctx.replaceDependencies({
    requireAdmin:(t,op)=>{gate(isValid('ADMIN',t));if(op)audit.push(op);},
    requireMemo:(m,t)=>gate(isValid('ADMIN',t)&&memo&&m==='memo'),
    requireViewer:t=>gate(isValid('ADMIN',t)||isValid('VISITOR',t)&&!terms),
    isValid,profileRequired:()=>profileRequired,replyRequired:()=>replyRequired,
    terms:()=>({required:terms}),browser:(_,t)=>{gate(isValid('VISITOR',t));return 'fixture-browser';},
    profile:()=>profileRequired?{}:{school:'テスト校',filter},
    blocked:()=>[],publication:()=>['テスト制限'],record:(_,a,id,title)=>audit.push([a,id,title]),
    audit:(_,op)=>audit.push(op),noCache:()=>{throw Error('stale cache accessed');},
  });
  return {ctx,calls,audit,change:s=>{if('profileRequired'in s)profileRequired=s.profileRequired;if('replyRequired'in s)replyRequired=s.replyRequired;
    if('terms'in s)terms=s.terms;if('filter'in s)filter=s.filter;if('admin'in s)admin=s.admin;if('visitor'in s)visitor=s.visitor;
    if('memo'in s)memo=s.memo;if('failed'in s)failed=s.failed;}};
}
test('original GAS public methods use the live store without altering role, terms, profile, reply or memo gates',()=>withStore(({store})=>{
  const {ctx,calls,audit,change}=gasHarness(store);
  assert.throws(()=>ctx.getLinks('invalid'),/認証/);
  assert.equal(calls.length,0);
  const admin=ctx.getLinks('admin');assert.equal(admin.links.length,3);assert.equal(admin.thumbnailSupportVersion,1);
  assert.deepEqual(plain(ctx.getLinks('visitor').links.map(r=>r.id)),['l1']);
  change({filter:'テスト制限'});assert.equal(ctx.getLinks('visitor').links.length,0);
  change({filter:'通常',terms:true});const before=calls.length;
  assert.equal(ctx.getLinks('visitor').termsRequired,true);assert.equal(calls.length,before);
  assert.throws(()=>ctx.getOfficialLinks('visitor'),/auth denied/);
  change({terms:false,profileRequired:true});assert.equal(ctx.getLinks('visitor').profileRequired,true);
  assert.equal(ctx.getOfficialLinks('visitor').profileRequired,true);
  change({profileRequired:false,replyRequired:true});assert.equal(ctx.getLinks('visitor').replyRequired,true);
  assert.equal(ctx.getOfficialLinks('visitor').replyRequired,true);
  change({replyRequired:false});
  for(const fn of [()=>ctx.getTrash('visitor'),()=>ctx.saveLink(args,'visitor'),()=>ctx.deleteLink('l1','visitor'),
    ()=>ctx.restoreTrash('t1','visitor'),()=>ctx.emptyTrash('visitor'),()=>ctx.deleteTrashPermanently('t1','visitor'),
    ()=>ctx.saveOfficialLink({id:'o1',name:'x',url:'https://example.invalid/'},'visitor'),
    ()=>ctx.deleteOfficialLink('o1','visitor'),()=>ctx.getMemos('wrong','admin'),()=>ctx.saveMemo({id:'m1',title:'t',body:'b'},'wrong','admin'),
    ()=>ctx.deleteMemo('m1','wrong','admin')]){
    const n=calls.length;assert.throws(fn,/auth denied/);assert.equal(calls.length,n);
  }
  assert.equal(ctx.getMemos('memo','admin').memos.length,1);
  assert.equal(ctx.saveMemo({id:'m1',title:'変更',body:'本文変更'},'memo','admin').memos[0].body,'本文変更');
  assert.equal(ctx.deleteMemo('m1','memo','admin').memos.length,0);
  assert.equal(ctx.saveOfficialLink({id:'o1',name:'更新公式',url:'https://official.example.invalid/updated'},'admin').links[0].name,'更新公式');
  assert.equal(ctx.getOfficialLinks('visitor').links[0].name,'更新公式');
  assert.equal(ctx.deleteOfficialLink('o1','admin').links.length,0);
  const saved=ctx.saveLink(args,'admin');assert.equal(saved.links.find(r=>r.id==='l1').title,'変更済み');
  assert.equal(ctx.getLinks('visitor').links.length,0);
  ctx.deleteLink('l1','admin');assert.equal(ctx.getTrash('admin').trash[0].id,'l1');
  ctx.restoreTrash('l1','admin');assert.equal(ctx.getLinks('admin').links.at(-1).id,'l1');
  assert.equal(ctx.deleteTrashPermanently('t1','admin').trash.length,0);
  assert.equal(ctx.emptyTrash('admin').deleted,0);
  assert.ok(audit.some(x=>Array.isArray(x)&&x[0]==='編集'&&x[1]==='l1'));
  change({failed:true});assert.throws(()=>ctx.getLinks('admin'),/Oracleとの通信/);
  assert.throws(()=>ctx.saveLink(args,'admin'),/Oracleとの通信/);
}));
