import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,createHash,randomBytes,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,mkdtempSync,rmSync,lstatSync,existsSync,chmodSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {once} from 'node:events';
import {importCoreBackup,inspectCoreStage,normalizeCoreSnapshot} from './legacy/core-import.mjs';
import {activateCoreStage,openCoreStore,inspectCoreDatabase} from './core-store.mjs';
import {backupCoreDatabase,inspectCoreBackup,restoreCoreDatabase} from './core-backup.mjs';
import {exportCoreRecovery} from './core-recovery.mjs';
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
const secret='c'.repeat(64);
const profile='visitor-'+createHash('sha256').update('favorites:'+secret).digest('hex');
const otherProfile='visitor-'+'a'.repeat(64);
function engagementFixture(){
  const f=fixture();f.version=2;
  f.engagement={favorites:[['利用者','リンクID'],[profile,'l1'],[profile,'deleted-link'],[otherProfile,'l2']],
    views:[['リンクID','閲覧数','公開'],['l1',42,false],['deleted-link',7,true],['l2',3,true]],viewsSource:'LinkViewCounts'};
  return f;
}
async function withStore(fn,engagement=false){
  const dir=mkdtempSync(join(tmpdir(),'linkbase-core-store-'));let store;
  try{
    const input=join(dir,'backup.json'),stage=join(dir,'stage'),path=join(dir,'core.sqlite');
    writeFileSync(input,JSON.stringify(engagement?engagementFixture():fixture()),{mode:0o600});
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
function gasHarness(store,engagement=false){
  const props={ORACLE_CORE_ENABLED:'1',ORACLE_CORE_API_ORIGIN:'https://core.example.invalid',ORACLE_CORE_ISSUER:issuer,
    ORACLE_CORE_SHARED_KEY:key,ORACLE_CORE_DATASET_ID:store.datasetId,ORACLE_CORE_ENGAGEMENT_ENABLED:engagement?'1':'0',DAILY_CORE_SPREADSHEET_ID:'fixture-sheet'};
  const calls=[],audit=[];let profileRequired=false,replyRequired=false,terms=false,filter='通常',admin=true,visitor=true,memo=true,failed=false,failViewRecord=false;
  class TestDate extends Date{constructor(...args){super(...(args.length?args:[time]));}static now(){return time;}}
  const logs=[['ID','リンクID','リンク名','URL','クリック日時','ブラウザID','推定閲覧秒数','戻った日時']];
  const sheet={getLastRow:()=>logs.length,getLastColumn:()=>8,appendRow:row=>logs.push(Array.from(row)),getRange:(row,col,n=1,w=1)=>{
    const values=()=>logs.slice(row-1,row-1+n).map(r=>r.slice(col-1,col-1+w));
    const display=()=>values().map(r=>r.map(v=>String(v)));
    return {getValues:values,getDisplayValues:display,getValue:()=>values()[0][0],createTextFinder:id=>({matchEntireCell(){return this;},matchCase(){return this;},findNext(){const i=logs.findIndex((v,i)=>i>=row-1&&i<row-1+n&&v[col-1]===id);return i<0?null:{getRow:()=>i+1};}})};
  }};
  const gate=(condition)=>{if(!condition)throw Error('auth denied');};
  const isValid=(role,token)=>role==='ADMIN'?admin&&token==='admin':role==='VISITOR'?visitor&&token==='visitor':false;
  const ctx=runInNewContext(gasSource+'\n({getLinks,saveLink,deleteLink,restoreTrash,getTrash,deleteTrashPermanently,emptyTrash,getOfficialLinks,saveOfficialLink,deleteOfficialLink,getMemos,saveMemo,deleteMemo,getVisitorFavorites,setVisitorFavorite,getLinkViewCounts,setLinkViewVisibility,recordLinkClick,reconcileOracleLinkViews_,'+
    'replaceDependencies:function(d) { requireAdmin_=d.requireAdmin;requireMemo_=d.requireMemo;requireLinkViewer_=d.requireViewer;'+
    'isSessionValid_=d.isValid;visitorProfileRequired_=d.profileRequired;visitorReplyGate_=d.replyRequired;'+
    'visitorTermsStatusForBrowser_=d.terms;visitorProfileBrowser_=d.browser;readVisitorChatProfile_=d.profile;'+
    'visitorBlockedLinkIds_=d.blocked;linkPublicationOptions_=d.publication;recordLinkOperation_=d.record;auditAdminOperation_=d.audit;'+
    'readChunkedJsonCache_=d.noCache;writeChunkedJsonCache_=d.noCache;ensureClickLogSheet_=d.clickSheet;}});',{
      Date:TestDate,
      PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k],setProperty:(k,v)=>{props[k]=v;},deleteProperty:k=>{delete props[k];}})},
      Utilities:{getUuid:()=>randomUUID(),Charset:{UTF_8:'UTF-8'},DigestAlgorithm:{SHA_256:'SHA-256'},computeDigest:(_,v)=>Array.from(createHash('sha256').update(v).digest()),computeHmacSha256Signature:(p,k)=>Array.from(createHmac('sha256',k).update(p).digest())},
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
        if(failed||failViewRecord&&proof.op==='views.record')throw Error('network');
        const result=store.execute(proof.op,plain(proof.args),{nonce:proof.nonce,time});
        return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({ok:true,v:1,datasetId:store.datasetId,nonce:proof.nonce,op:proof.op,result})};
      }},
      LockService:{getScriptLock:()=>({waitLock:()=>{},releaseLock:()=>{}})},
      CacheService:{getScriptCache:()=>({get:()=> 'fixture-browser',put:()=>{}})},
      SpreadsheetApp:{flush:()=>{},openById:()=>{if(!engagement)throw Error('unexpected spreadsheet core access');return {getSheetByName:n=>{assert.equal(n,'ClickLogs');return sheet;}};}},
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
    audit:(_,op)=>audit.push(op),noCache:()=>{throw Error('stale cache accessed');},clickSheet:()=>sheet,
  });
  return {ctx,calls,audit,logs,props,change:s=>{if('profileRequired'in s)profileRequired=s.profileRequired;if('replyRequired'in s)replyRequired=s.replyRequired;
    if('terms'in s)terms=s.terms;if('filter'in s)filter=s.filter;if('admin'in s)admin=s.admin;if('visitor'in s)visitor=s.visitor;
    if('memo'in s)memo=s.memo;if('failed'in s)failed=s.failed;if('failViewRecord'in s)failViewRecord=s.failViewRecord;}};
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

test('version 2 engagement import preserves orphan references, order, private counts and source provenance',()=>withStore(({activated,stage,store})=>{
  assert.equal(activated.engagement.ready,true);
  assert.equal(activated.engagement.favoriteCount,3);
  assert.equal(activated.engagement.viewCount,3);
  assert.deepEqual(inspectCoreStage(stage).engagement,{favoriteCount:3,viewCount:3,favoritesPresent:true,viewsSource:'LinkViewCounts'});
  assert.deepEqual(store.execute('favorites.get',{profile}).ids,['l1','deleted-link']);
  assert.deepEqual(store.execute('favorites.get',{profile:otherProfile}).ids,['l2']);
  assert.deepEqual(store.execute('views.get',{}).entries.find(x=>x.id==='l1'),{id:'l1',count:42,public:false});
  const f=engagementFixture();f.engagement.favorites.push([profile,'l1']);
  assert.throws(()=>normalizeCoreSnapshot(f),/engagement/);
  const g=engagementFixture();g.engagement.views[1][1]=-1;
  assert.throws(()=>normalizeCoreSnapshot(g),/engagement/);
  const h=engagementFixture();h.engagement.views[1][2]='unknown';
  assert.throws(()=>normalizeCoreSnapshot(h),/engagement/);
},true));
test('version 1 stage never silently activates empty engagement',()=>withStore(({store})=>{
  assert.equal(store.status.engagement.ready,false);
  assert.throws(()=>store.execute('views.get',{}),/engagement_not_ready/);
  assert.throws(()=>store.execute('favorites.get',{profile}),/engagement_not_ready/);
}));
test('view events are idempotent across process restart, preserve visibility, and roll back conflicting batches',()=>withStore(({store,path})=>{
  const event={eventId:randomUUID(),id:'l1',recordedAt:new Date(time).toISOString()};
  const old={...event,eventId:randomUUID(),recordedAt:date};
  assert.deepEqual(mutation(store,'views.record',{events:[old,event]}),{ok:true,counted:1,alreadyCounted:0,historical:1});
  const db=openCoreStore(path);
  try{
    assert.deepEqual(mutation(db,'views.record',{events:[event]}),{ok:true,counted:0,alreadyCounted:1,historical:0});
    const fresh={...event,eventId:randomUUID()};
    assert.throws(()=>mutation(db,'views.record',{events:[fresh,{...event,id:'l2'}]}),/event_conflict/);
    assert.deepEqual(db.execute('views.get',{}).entries.find(v=>v.id==='l1'),{id:'l1',count:43,public:false});
    assert.equal(mutation(db,'views.record',{events:[fresh]}).counted,1);
    mutation(db,'views.visibility',{id:'l1',visible:true});
    assert.equal(db.execute('views.get',{}).entries.find(v=>v.id==='l1').count,44);
    assert.equal(db.execute('views.get',{}).entries.find(v=>v.id==='l1').public,true);
  }finally{db.close();}
},true));
test('actual GAS engagement entry points preserve visitor identity and visibility gates; lost RPC can be replayed/reconciled',()=>withStore(({store})=>{
  const {ctx,logs,calls,props,change}=gasHarness(store,true);
  assert.deepEqual(plain(ctx.getVisitorFavorites(secret,'visitor').ids),['l1','deleted-link']);
  assert.deepEqual(plain(ctx.getVisitorFavorites('b'.repeat(64),'visitor').ids),[]);
  assert.throws(()=>ctx.getVisitorFavorites(secret,'admin'),/認証/);
  assert.throws(()=>ctx.setVisitorFavorite('l2',true,secret,'visitor'),/公開/);
  assert.equal(ctx.setVisitorFavorite('deleted-link',false,secret,'visitor').favorite,false);
  assert.deepEqual(plain(ctx.getVisitorFavorites(secret,'visitor').ids),['l1']);
  change({filter:'テスト制限'});
  assert.throws(()=>ctx.setVisitorFavorite('l1',true,secret,'visitor'),/公開/);
  change({filter:'通常'});
  assert.deepEqual(plain(ctx.getLinkViewCounts('visitor').links),[{id:'l1'}]);
  assert.equal(ctx.getLinkViewCounts('admin').links.find(r=>r.id==='l1').count,42);
  assert.throws(()=>ctx.setLinkViewVisibility('l1',true,'visitor'),/auth denied/);
  ctx.setLinkViewVisibility('l1',true,'admin');
  assert.deepEqual(plain(ctx.getLinkViewCounts('visitor').links),[{id:'l1',count:42}]);
  const visit=randomUUID();
  ctx.recordLinkClick('l1','fixture-browser','visitor',visit);
  ctx.recordLinkClick('l1','fixture-browser','visitor',visit);
  assert.equal(logs.length,2);
  assert.equal(ctx.getLinkViewCounts('visitor').links[0].count,43);
  change({failViewRecord:true});
  const retry=randomUUID();
  assert.throws(()=>ctx.recordLinkClick('l1','fixture-browser','visitor',retry),/通信/);
  assert.equal(logs.length,3);
  change({failViewRecord:false});
  ctx.recordLinkClick('l1','fixture-browser','visitor',retry);
  assert.equal(logs.length,3);assert.equal(ctx.getLinkViewCounts('visitor').links[0].count,44);
  change({failViewRecord:true});
  assert.throws(()=>ctx.recordLinkClick('l1','fixture-browser','visitor',randomUUID()),/通信/);
  change({failViewRecord:false});
  assert.throws(()=>ctx.reconcileOracleLinkViews_(),/有効化/);
  props.ORACLE_CORE_VIEW_RECONCILE_ENABLED='1';
  ctx.reconcileOracleLinkViews_();
  assert.equal(props.ORACLE_CORE_VIEW_RECONCILE_ENABLED,'0');
  assert.equal(ctx.getLinkViewCounts('visitor').links[0].count,45);
  props.ORACLE_CORE_VIEW_RECONCILE_ENABLED='1';
  ctx.reconcileOracleLinkViews_();
  assert.equal(ctx.getLinkViewCounts('visitor').links[0].count,45);
  change({terms:true});
  const before=logs.length;assert.throws(()=>ctx.recordLinkClick('l1','fixture-browser','visitor',randomUUID()),/auth denied/);
  assert.equal(logs.length,before);
  assert.ok(calls.includes('views.record'));
},true));

test('private live database backup and verified restore retain all six collections and event receipts without modifying source',()=>withStore(({dir,path,store})=>{
  const event={eventId:randomUUID(),id:'l1',recordedAt:new Date(time).toISOString()};
  const receipt=nonce();
  mutation(store,'views.record',{events:[event]},receipt);
  mutation(store,'memos.save',{id:'m2',title:'更新メモ',body:'非公開本文'});
  const before=inspectCoreDatabase(path),backup=join(dir,'archive'),dest=join(dir,'restored.sqlite');
  const result=backupCoreDatabase(path,backup);
  assert.deepEqual(result.status,before);
  assert.deepEqual(inspectCoreBackup(backup),result);
  assert.equal(lstatSync(join(backup,'core.sqlite')).mode&0o077,0);
  assert.equal(lstatSync(join(backup,'backup.json')).mode&0o077,0);
  assert.equal(lstatSync(backup).mode&0o077,0);
  assert.throws(()=>backupCoreDatabase(path,backup),/EEXIST/);
  mutation(store,'links.delete',{id:'l1'});
  assert.equal(store.execute('links.get',{}).links.some(x=>x.id==='l1'),false);
  assert.deepEqual(restoreCoreDatabase(backup,dest),before);
  const restored=openCoreStore(dest);
  try{
    assert.equal(restored.datasetId,store.datasetId);
    assert.equal(restored.execute('links.get',{}).links.some(x=>x.id==='l1'),true);
    assert.deepEqual(restored.execute('favorites.get',{profile}).ids,['l1','deleted-link']);
    assert.equal(restored.execute('memos.get',{}).memos.some(m=>m.body==='非公開本文'),true);
    assert.equal(restored.execute('views.get',{}).entries.find(x=>x.id==='l1').count,43);
    assert.throws(()=>mutation(restored,'views.record',{events:[event]},receipt),/replayed_request/);
    assert.equal(mutation(restored,'views.record',{events:[event]}).alreadyCounted,1);
  }finally{restored.close();}
  assert.throws(()=>restoreCoreDatabase(backup,dest),/EEXIST/);
  assert.equal(store.execute('links.get',{}).links.some(x=>x.id==='l1'),false);
},true));
test('backup and restore refuse tampered, shared, symlinked and pre-existing paths',()=>withStore(({dir,path})=>{
  const backup=join(dir,'archive');
  backupCoreDatabase(path,backup);
  const link=join(dir,'alias.sqlite');
  symlinkSync(path,link);
  assert.throws(()=>backupCoreDatabase(link,join(dir,'bad')),/Private owned/);
  assert.equal(existsSync(join(dir,'bad')),false);
  const file=join(backup,'core.sqlite'),original=readFileSync(file);
  chmodSync(file,0o644);
  assert.throws(()=>inspectCoreBackup(backup),/Private owned/);
  chmodSync(file,0o600);
  const changed=Buffer.from(original);changed[changed.length-1]^=1;writeFileSync(file,changed);
  assert.throws(()=>restoreCoreDatabase(backup,join(dir,'invalid.sqlite')),/checksum/);
  assert.equal(existsSync(join(dir,'invalid.sqlite')),false);
  writeFileSync(file,original);
  const manifest=join(backup,'backup.json'),data=JSON.parse(readFileSync(manifest,'utf8'));
  data.status.counts.Links++;
  writeFileSync(manifest,JSON.stringify(data));
  assert.throws(()=>inspectCoreBackup(backup),/validation mismatch/);
},true));

test('recovery export reimports the six actual collections including current counts, hidden links and trashed records',()=>withStore(({dir,path,store})=>{
  mutation(store,'links.delete',{id:'l1'});
  mutation(store,'views.record',{events:[{eventId:randomUUID(),id:'l2',recordedAt:new Date(time).toISOString()}]});
  mutation(store,'memos.save',{id:'m2',title:'復元用',body:'秘密の本文'});
  const backup=join(dir,'archive'),output=join(dir,'recovery.json'),stage=join(dir,'recovery-stage'),newDb=join(dir,'recovery.sqlite');
  backupCoreDatabase(path,backup);
  const result=exportCoreRecovery(backup,output);
  assert.equal(result.automaticRollback,false);
  assert.equal(result.version,2);
  assert.equal(lstatSync(output).mode&0o077,0);
  assert.throws(()=>exportCoreRecovery(backup,output),/EEXIST/);
  importCoreBackup(output,stage);activateCoreStage(stage,newDb);
  const restored=openCoreStore(newDb);
  try{
    for(const op of ['links.get','trash.get','official.get','memos.get','views.get'])assert.deepEqual(restored.execute(op,{}),store.execute(op,{}));
    assert.deepEqual(restored.execute('favorites.get',{profile}),store.execute('favorites.get',{profile}));
    assert.notEqual(restored.datasetId,store.datasetId);
  }finally{restored.close();}
},true));
